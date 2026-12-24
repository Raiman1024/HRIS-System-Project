'use strict';
// 13th month pay (owner, 2026-12-02: "is it possible to add the 13 month pay?", then "Yes, build part 1"): what each
// person gets for a year, worked out as the law says it (PD 851) - the basic pay earned in that year, divided by 12.
//   Counted: each payslip's basic pay (paid Saturdays and paid leave are in it) minus its absences (Leave Without Pay is
//            inside them) and late. Not counted: overtime, night differential, extra hours, holiday pay, allowances,
//            the Meal and other custom items - they are not basic pay.
//   The year is its DAYS, January 1 to December 31 (owner, 2026-12-09: "the start of counting of the 13 month is form
//            january to december"; chose "Days Jan 1 to Dec 31" over the payrolls of January to December). A payslip
//            belongs to the year of its payroll (employee_payslips.month), but the January 15th payroll starts in late
//            December: only its days from January 1 count (the attendance check from that day, as for "Counting starts");
//            its days of December count in the year before. And the last days of December, after the December 30th
//            payroll's cutoff, are on next year's January 15th payroll: they count in this year (year_end), as the
//            attendance check has them up to December 31 - the days so far as they are, the days still to come as full
//            days, as for the payrolls not made yet.
//   Every saved payslip counts as it is now, also one not final yet (its days so far).
//   Before the HRIS: the payrolls of the year made before the system (in TEST the payslips start in October 2026) are
//            not in it, so the admin types each person's basic pay earned in them, once (before_pay).
//   The admin can also type the amount itself (amount); then it stays as typed, whatever comes in later, until it is
//            cleared and the worked-out amount is used again.
//   Payrolls not made yet (part 2, owner 2026-12-02: "start it"): the year's payrolls from the person's first payslip
//            of the year (or, with none, the company's first) that have no payslip yet are counted as the attendance
//            check has them - the days so far as they are, the days still to come as full days (daily rate × (pay days
//            + days to come) − absences − late; payslip-attendance.js). An open payslip adds its days to come the same
//            way. So on the December 15th payday the amount already covers the rest of December.
// Paid on the December 15th payslip (part 2): when a payslip of a year's December 15th payroll is made - by the automatic
// payroll, the Manual tab or the editor - it gets the line "13th month pay" with the amount this window shows for that
// person at that moment (onNewPayslip, called by payslips.js before it saves). The line is an added custom item, so every
// payslip screen, the print, the signed PDF and take-home show it with nothing else changed; the employee signs it with
// the payslip. A payslip already saved is never changed by this (the admin changes or clears the line in its editor).
// The payroll check (payroll-check.js) leaves the line out when it compares take-home with an earlier payslip, so the
// automatic payroll does not hold every December 15th payslip as "much higher than before".
// The admin's, on the Payroll page ("13th month pay" window, public/thirteenth-month.js). A developer account sees the
// amounts as ********* (developer.js: an /api/payroll/ answer) and can't save.
//
// "Counting starts": a day from which the year's basic pay counts (count_from). Empty = the DATE HIRED (owner, 2026-12-09:
// "on the 13 month the start is when the employee hired"); someone hired before the year began counts the whole year. The
// admin can type another day for one person in this window. A payslip whose cutoff ends before it is left out; one that
// crosses it counts only its days from it (the attendance check with that day as the start - payslip-attendance.js
// startsFrom); payrolls not made yet count from it too. (From 2026-12-02 to 2026-12-09 it was the probationary start, 2
// months after the date hired - the training left out; the owner then counted the training too and removed the Payroll
// table's "Probationary start" column. A day typed for someone in those days stays as typed.)
//
//   table thirteenth_month (employee_id, year, before_pay, amount, count_from, updated_by, updated_by_name, updated_at) -
//         made on first use; a row only for someone the admin typed something for (all cleared = the row is removed)
//   GET /api/payroll/thirteenth-month?year=2026   admin: { year, rows: [...], totals: {...} }
//   PUT /api/payroll/thirteenth-month             admin: { year, rows: [{ employee_id, before_pay, amount, count_from }] }
//                                                 - the amounts null (cleared) or pesos from 0 to 99,999,999.99, 2
//                                                 decimals at most; count_from null or a day of that year (YYYY-MM-DD);
//                                                 answers the year again, as GET does
//   PUT  /api/payroll/thirteenth-month/settings  admin: { auto: true | false }
//   POST /api/payroll/thirteenth-month/send      admin: { year, month, period, skip: [employee ids] }
// (Registered before server.js's PUT /api/payroll/:employeeId, which would take this path otherwise.)
//
// Sending (owner, 2026-12-02: "can you do like there's a option can be send the 13 month pay?"; chose "Send button +
// on/off"): the admin can send it - pick a payroll of the year whose payday is on or before December 24 (the law's last
// day; only a recent or coming one: from 20 days back), see who gets how much, leave anyone out, and send. Each person's
// line goes on that payroll's payslip at once when it is made already (a signed one then asks for the signature again,
// payslips.js fingerprint), else when it is made (onNewPayslip). One 13th month line a year for each person: someone
// whose payslip of the year has one already is left alone. A switch, "auto", decides whether the December 15th payroll
// adds it by itself when nothing was sent (on until the admin switches it off). Kept in payroll_settings (late-rule.js's
// table) as the row 'thirteenth_month': { auto, sent: { "2026": { month, period, skip, at, by } } }.
const { identity } = require('./notifications');
const { withoutHidden } = require('./viewer');
const { detectMany } = require('./payslip-attendance');
const clock = require('./clock');
const { schedule } = require('./public/payroll-calendar.js');
const { paydayRows } = require('./payroll-dates');

const TABLE = `CREATE TABLE IF NOT EXISTS thirteenth_month (
  employee_id INT NOT NULL,
  year SMALLINT NOT NULL,
  before_pay DECIMAL(12,2) NULL,
  amount DECIMAL(12,2) NULL,
  count_from DATE NULL,
  updated_by INT NULL,
  updated_by_name VARCHAR(120) NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (employee_id, year)
)`;
// (a table made before "Counting starts": its column added, nothing else touched)
const MIGRATION = 'ALTER TABLE thirteenth_month ADD COLUMN IF NOT EXISTS count_from DATE NULL AFTER amount';
const MAX_CENTS = 9999999999; // (₱99,999,999.99, as the payslips' amounts)
const none = (error) => { if (error && error.code === 'ER_NO_SUCH_TABLE') return [[]]; throw error; };
const cents = (value) => Math.round(Number((Number(value || 0) * 100).toPrecision(15)));
const pesos = (c) => Math.round(c) / 100;
const thisYear = () => Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric' }).format(new Date()));
const isOpen = (slip) => { try { const d = typeof slip.attendance_detail === 'string' ? JSON.parse(slip.attendance_detail) : slip.attendance_detail; return !!d && d.open === true; } catch { return false; } };
const refused = (message) => Object.assign(new Error(message), { status: 400 });
// the payslip line, and how it is known on a payslip: by its name ("13th month pay", any capitals; "13th month" too)
const NAME = '13th month pay';
const isThirteenth = (name) => /^13th[\s-]*month(\s+pay)?$/i.test(String(name || '').replace(/\s+/g, ' ').trim());
const itemsOf = (slip) => { let items = slip && slip.custom_items; if (typeof items === 'string') { try { items = JSON.parse(items); } catch { items = null; } } return Array.isArray(items) ? items : []; };
// the 13th month pay on a payslip (pesos; 0 when it has none)
const thirteenthIn = (slip) => itemsOf(slip).reduce((sum, item) => sum + (item && item.kind === 'add' && isThirteenth(item.name) ? cents(item.amount) : 0), 0) / 100;
// the year's 24 payrolls in order, as 'YYYY-MM|period' (the text sorts as the payrolls do)
const keyOf = (month, period) => `${month}|${Number(period) === 2 ? 2 : 1}`;
const payrollsOf = (year) => Array.from({ length: 24 }, (_, k) => keyOf(`${year}-${String(Math.floor(k / 2) + 1).padStart(2, '0')}`, (k % 2) + 1));
const payrollOfKey = (key) => (key ? { month: key.slice(0, 7), period: Number(key.slice(8)) } : null);

// (the same table as the late rule's - late-rule.js; whichever comes first makes it)
const SETTINGS = `CREATE TABLE IF NOT EXISTS payroll_settings (
  setting_key VARCHAR(64) NOT NULL PRIMARY KEY,
  setting_value TEXT NULL,
  updated_by INT NULL,
  updated_by_name VARCHAR(120) NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
)`;
const SETTING_KEY = 'thirteenth_month';
let made = null;
const ready = (pool) => { if (!made) made = pool.query(TABLE).then(() => pool.query(MIGRATION)).then(() => pool.query(SETTINGS)).catch((error) => { made = null; throw error; }); return made; };
// the switch and what was sent: { auto, sent: { year: { month, period, skip: [ids], at, by } } }
async function readSettings(pool) {
  const [rows] = await pool.query('SELECT setting_value FROM payroll_settings WHERE setting_key = ?', [SETTING_KEY]).catch(none);
  let value = null; try { value = rows && rows[0] ? JSON.parse(rows[0].setting_value) : null; } catch { value = null; }
  const sent = value && value.sent && typeof value.sent === 'object' ? value.sent : {};
  return { auto: !(value && value.auto === false), sent };
}
async function writeSettings(db, settings, user) {
  await db.query('INSERT INTO payroll_settings (setting_key, setting_value, updated_by, updated_by_name) VALUES (?, ?, ?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value), updated_by = VALUES(updated_by), updated_by_name = VALUES(updated_by_name)',
    [SETTING_KEY, JSON.stringify({ auto: settings.auto, sent: settings.sent }), user ? user.id : null, user ? String(user.name || user.username || '').slice(0, 120) : null]);
}
// the payroll a year's 13th month goes on: the one it was sent for, else the December 15th payroll while "auto" is on
function targetOf(settings, year) {
  const sent = settings.sent[String(year)];
  if (sent && /^\d{4}-\d{2}$/.test(String(sent.month)) && [1, 2].includes(Number(sent.period))) return { month: sent.month, period: Number(sent.period), skip: Array.isArray(sent.skip) ? sent.skip.map(Number) : [], source: 'sent', at: sent.at || null, by: sent.by || '' };
  return settings.auto ? { month: `${year}-12`, period: 1, skip: [], source: 'auto', at: null, by: '' } : null;
}
// the paydays of a year's payrolls, as the payslips have them (the company's cutoffs and moved paydays)
async function paydaysOf(pool, year) {
  const [rows] = await pool.query('SELECT employee_id, month, period, cutoff, release_date FROM payroll_dates WHERE employee_id = 0').catch(none);
  const all = rows.filter((row) => realDay(String(row.cutoff)) && realDay(String(row.release_date))).concat(await paydayRows(pool));
  const out = new Map();
  for (let m = 1; m <= 12; m++) schedule(year, m, all).forEach((cut, i) => out.set(keyOf(`${year}-${String(m).padStart(2, '0')}`, i + 1), cut.release.toISOString().slice(0, 10)));
  return out;
}
const manilaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(clock.now());
// the payrolls it can be sent on: of that year, payday on or before December 24, from 20 days back
// (with who has a payslip of it already: made = employee ids - their line goes on at once)
async function sendPayrolls(pool, year) {
  const paydays = await paydaysOf(pool, year), from = new Date(Date.parse(manilaToday() + 'T00:00:00Z') - 20 * 864e5).toISOString().slice(0, 10);
  const list = [...paydays].filter(([, payday]) => payday <= `${year}-12-24` && payday >= from).map(([key, payday]) => ({ ...payrollOfKey(key), payday, made: [] }));
  if (list.length) {
    const [slips] = await pool.query('SELECT employee_id, month, period FROM employee_payslips WHERE month IN (?)', [[...new Set(list.map((p) => p.month))]]).catch(none);
    for (const s of slips) { const p = list.find((x) => x.month === s.month && x.period === Number(s.period)); if (p) p.made.push(Number(s.employee_id)); }
  }
  return list;
}
const YMD =/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const realDay = (text) => YMD.test(text) && new Date(text + 'T00:00:00Z').toISOString().slice(0, 10) === text;
// "Counting starts": null (cleared) or a real day of that year
function readDay(value, year) {
  if (value === null || value === undefined || value === '') return null;
  const text = typeof value === 'string' ? value.trim() : '';
  if (!realDay(text) || !text.startsWith(`${year}-`)) throw refused(`Choose a counting start date in ${year}, or leave it empty.`);
  return text;
}

// a year the window can show: 2000 to next year
function readYear(value) {
  const text = String(value ?? '').trim();
  if (!/^\d{4}$/.test(text) || Number(text) < 2000 || Number(text) > thisYear() + 1) throw refused('Choose a year from 2000 to ' + (thisYear() + 1) + '.');
  return Number(text);
}
// pesos typed by the admin: null (cleared), or 0 to 99,999,999.99 with 2 decimals at most (commas allowed) - in cents
function readPesos(value, what) {
  if (value === null || value === undefined || value === '') return null;
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim().replace(/,/g, '').replace(/^₱\s*/, '') : '';
  if (!/^\d+(\.\d{1,2})?$/.test(text)) throw refused(`Type ${what} in pesos, with up to 2 decimals.`);
  const c = cents(text);
  if (c > MAX_CENTS) throw refused(`Type ${what} up to ₱99,999,999.99.`);
  return c;
}

// The year for everyone (or one person: only = an employee id): each person's payslips of the year added up, the
// payrolls not made yet, what the admin typed, the amount, and the payslip of the year that has (or is to have) the
// 13th month line
async function yearOf(pool, year, only = 0) {
  await ready(pool);
  const settings = await readSettings(pool), target = targetOf(settings, year);
  // (the year's first and last day; its first payroll - the January 15th, which starts in late December - and next
  // year's, which has the last days of December)
  const yearStart = `${year}-01-01`, yearEnd = `${year}-12-31`, firstKey = keyOf(`${year}-01`, 1), nextKey = keyOf(`${year + 1}-01`, 1);
  const [[slips], [saved], [accounts]] = await Promise.all([
    pool.query('SELECT employee_id, month, period, basic, absent_deduction, late_deduction, attendance_detail, custom_items FROM employee_payslips WHERE month >= ? AND month <= ?', [`${year}-01`, `${year}-12`]).catch(none),
    pool.query("SELECT employee_id, before_pay, amount, DATE_FORMAT(count_from, '%Y-%m-%d') AS count_from, updated_by_name, updated_at FROM thirteenth_month WHERE year = ?", [year]),
    pool.query("SELECT id, full_name, username, employee_number, position, role, is_developer, is_hidden, employment_status, DATE_FORMAT(date_hired, '%Y-%m-%d') AS date_hired FROM users")
  ]);
  const slipsOf = new Map(), savedOf = new Map(saved.map((row) => [String(row.employee_id), row]));
  for (const slip of slips) { const key = String(slip.employee_id); if (!slipsOf.has(key)) slipsOf.set(key, []); slipsOf.get(key).push(slip); }
  const hiredBy = (person) => { const d = Number(String(person.date_hired || '').slice(0, 4)); return !d || d <= year; };
  // who is listed: every employee account hired by that year, and anyone else with a payslip of the year or something
  // typed for it (an admin account that is paid); never a developer or a hidden account
  const people = withoutHidden(accounts).filter((person) => !Number(person.is_developer) && (!only || Number(person.id) === Number(only))
    && ((person.role === 'employee' && hiredBy(person)) || slipsOf.has(String(person.id)) || savedOf.has(String(person.id))));
  // the payrolls in the HRIS: from the person's first payslip of the year, or the company's first when they have none
  // (none at all in that year: every payroll of it is before the HRIS, typed by the admin)
  const companyFirst = slips.map((slip) => keyOf(slip.month, slip.period)).sort()[0] || null;
  const all = payrollsOf(year), plan = new Map(), wanted = new Set(), startsFrom = new Map();
  for (const person of people) {
    const mine = (slipsOf.get(String(person.id)) || []).sort((a, b) => (keyOf(a.month, a.period) < keyOf(b.month, b.period) ? -1 : 1));
    const have = new Set(mine.map((slip) => keyOf(slip.month, slip.period))), from = mine.length ? keyOf(mine[0].month, mine[0].period) : companyFirst;
    const toCome = from ? all.filter((key) => key >= from && !have.has(key)) : [], open = mine.filter(isOpen).map((slip) => keyOf(slip.month, slip.period));
    // "Counting starts": the payrolls of their payslips are checked too, to know which are before that day, after it, or
    // cross it; the first payroll in the HRIS is checked for everyone, for the day it starts on
    // (a day the admin typed wins; else the date hired, when it is after the year began - one in a later year leaves the
    // whole year out: not hired yet)
    const typedRow = savedOf.get(String(person.id)), typedStart = typedRow && realDay(String(typedRow.count_from || '')) && String(typedRow.count_from).startsWith(`${year}-`) ? String(typedRow.count_from) : null;
    const hiredDay = realDay(String(person.date_hired || '')) ? String(person.date_hired) : null, start = typedStart || (hiredDay && hiredDay > `${year}-01-01` ? hiredDay : null);
    // (and no day before January 1: the January 15th payroll's days of December belong to the year before)
    const countStart = start || yearStart;
    startsFrom.set(Number(person.id), countStart);
    plan.set(String(person.id), { mine, from, toCome, open, start, typedStart, countStart });
    // (the January 15th payslip is checked for the day its days start; next year's January 15th payroll for the days up
    // to December 31 - for everyone counted by then)
    [...toCome, ...open, ...(start ? [...have] : have.has(firstKey) ? [firstKey] : []), ...(from ? [from] : []), ...(countStart <= yearEnd ? [nextKey] : [])].forEach((key) => wanted.add(key));
  }
  // the attendance check of those payrolls, all at once: the days so far as they are, the days still to come as full days
  // (none before a person's "Counting starts")
  const checks = wanted.size ? await detectMany(pool, people.map((person) => Number(person.id)), [...wanted].map((key) => [key.slice(0, 7), Number(key.slice(8))]), clock.now(), { startsFrom, endsBy: yearEnd }) : new Map();
  const checkOf = (id, key) => { const mine = checks.get(Number(id)); return mine ? mine.get(key) : null; };
  const rateOf = (det) => (det && !det.rate_missing ? Number(det.daily_rate) || 0 : 0);
  const rows = people.map((person) => {
    const { mine, from, toCome, open, start, typedStart, countStart } = plan.get(String(person.id));
    let basic = 0, absent = 0, late = 0, coming = 0, noRate = false, leftOut = 0, part = 0;
    for (const slip of mine) {
      const key = keyOf(slip.month, slip.period), det = start || key === firstKey ? checkOf(person.id, key) : null;
      // (all of its cutoff before "Counting starts": left out; crossing it: only its days from then, as the attendance
      // check has them; after it: the payslip as it is)
      if (det && det.period_end && String(det.period_end) < countStart) { leftOut += 1; continue; }
      if (det && det.period_start && String(det.period_start) < countStart) {
        part += 1;
        if (rateOf(det)) { basic += Math.round(rateOf(det) * Number(det.pay_days) * 100); absent += cents(det.deductions && det.deductions.absent); late += cents(det.deductions && det.deductions.late); }
        continue;
      }
      basic += cents(slip.basic); absent += cents(slip.absent_deduction); late += cents(slip.late_deduction);
    }
    for (const key of toCome) {
      const det = checkOf(person.id, key); if (!det) continue;
      if (!rateOf(det)) { noRate = true; continue; }
      coming += Math.max(0, Math.round(rateOf(det) * (Number(det.pay_days) + Number(det.days_to_come)) * 100) - cents(det.deductions && det.deductions.absent) - cents(det.deductions && det.deductions.late));
    }
    // (an open payslip has its days so far: its days still to come are added as full days)
    for (const key of open) { const det = checkOf(person.id, key); if (det && rateOf(det)) coming += Math.round(rateOf(det) * Number(det.days_to_come) * 100); }
    // (the last days of December, on next year's January 15th payroll: its days up to December 31, the days so far as they
    // are and the days still to come as full days, minus its absences and late up to then)
    let lastPay = 0, lastDays = null;
    const endCheck = countStart <= yearEnd ? checkOf(person.id, nextKey) : null;
    if (endCheck && endCheck.period_start && String(endCheck.period_start) <= yearEnd) {
      if (!rateOf(endCheck)) noRate = true;
      else lastPay = Math.max(0, Math.round(rateOf(endCheck) * (Number(endCheck.pay_days) + Number(endCheck.days_to_come)) * 100) - cents(endCheck.deductions && endCheck.deductions.absent) - cents(endCheck.deductions && endCheck.deductions.late));
      lastDays = { from: String(endCheck.period_start) > countStart ? String(endCheck.period_start) : countStart, to: yearEnd, payroll: payrollOfKey(nextKey), days_to_come: Number(endCheck.days_to_come) || 0 };
    }
    const earned = Math.max(0, basic - absent - late), row = savedOf.get(String(person.id));
    const before = row && row.before_pay !== null ? cents(row.before_pay) : null, typed = row && row.amount !== null ? cents(row.amount) : null;
    const counted = earned + coming + lastPay + (before || 0), worked = Math.round(counted / 12);
    const payroll = (slip) => (slip ? { month: slip.month, period: Number(slip.period) === 2 ? 2 : 1 } : null);
    // the payslip with the 13th month line - any payslip of the year that has one, else the payroll it goes on when that
    // payslip is made already (0 = made without one)
    const december = mine.find((slip) => thirteenthIn(slip) > 0) || (target ? mine.find((slip) => slip.month === target.month && Number(slip.period) === target.period) : null);
    // from which day the year counts (the later of "Counting starts" and the date hired; null = the whole year), and
    // whether the payrolls before the HRIS need a basic pay typed: only when counting starts before the HRIS's first day
    const hired = realDay(String(person.date_hired || '')) ? String(person.date_hired) : null;
    const countsFrom = start && (!hired || start > hired) ? start : hired && hired >= `${year}-01-01` ? hired : null;
    const firstCheck = from ? checkOf(person.id, from) : null, hrisStart = firstCheck && firstCheck.period_start ? String(firstCheck.period_start) : null;
    const beforeNeeded = (countsFrom || `${year}-01-01`) <= `${year}-12-31` && (!hrisStart || (countsFrom || `${year}-01-01`) < hrisStart);
    // (where the day comes from: typed by the admin, the date hired, or none - the whole year)
    const countSource = typedStart ? 'typed' : countsFrom ? 'hired' : null;
    return {
      employee_id: person.id, name: person.full_name || person.username || 'Employee', employee_number: person.employee_number || '', position: person.position || '',
      role: person.role, employment_status: person.employment_status || '', date_hired: person.date_hired || null,
      payslips: mine.length, payslips_open: open.length, first_payroll: payroll(mine[0]), last_payroll: payroll(mine[mine.length - 1]), hris_from: payrollOfKey(from),
      basic_pay: pesos(basic), absent_deduction: pesos(absent), late_deduction: pesos(late), earned_pay: pesos(earned),
      to_come_pay: pesos(coming), to_come_payrolls: toCome.map(payrollOfKey), to_come_open: open.length, year_end_pay: pesos(lastPay), year_end: lastDays, rate_missing: noRate,
      count_from: typedStart, count_source: countSource, counts_from: countsFrom, payslips_left_out: leftOut, payslips_part: part, hris_start: hrisStart, before_needed: beforeNeeded,
      before_pay: before === null ? null : pesos(before), counted_pay: pesos(counted), worked_amount: pesos(worked),
      amount: typed === null ? null : pesos(typed), final_amount: pesos(typed === null ? worked : typed),
      on_payslip: december ? { month: december.month, period: Number(december.period) === 2 ? 2 : 1, open: isOpen(december), thirteenth_pay: thirteenthIn(december) } : null,
      left_out: !!(target && target.skip.includes(Number(person.id))),
      updated_by_name: row ? row.updated_by_name || '' : '', updated_at: row ? row.updated_at : null
    };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const totals = rows.reduce((t, r) => { t.people += 1; t.counted += cents(r.counted_pay); t.coming += cents(r.to_come_pay) + cents(r.year_end_pay); t.amount += cents(r.final_amount); if (r.amount !== null) t.changed += 1; if (r.before_pay !== null) t.before += 1; t.open += r.payslips_open; return t; },
    { people: 0, counted: 0, coming: 0, amount: 0, changed: 0, before: 0, open: 0 });
  return { year, rows, totals: { people: totals.people, counted_pay: pesos(totals.counted), to_come_pay: pesos(totals.coming), total_amount: pesos(totals.amount), changed: totals.changed, before_typed: totals.before, payslips_open: totals.open },
    auto: settings.auto, target: target ? { month: target.month, period: target.period, source: target.source, at: target.at, by: target.by } : null };
}

// A payslip about to be saved (payslips.js putPayslip, before its own checks): when it is a NEW payslip of the payroll
// the year's 13th month goes on (the one it was sent for, else the December 15th payroll while "auto" is on), for
// someone not left out of the send and with no 13th month line on any payslip of the year yet, the line is added with
// the amount the window shows for that person now (nothing when that is ₱0.00, or the payslip already has the 20 custom
// items it can hold). A payslip already saved is left alone.
async function onNewPayslip(pool, b) {
  if (!b || ![1, 2].includes(Number(b.period)) || typeof b.month !== 'string' || !/^\d{4}-\d{2}$/.test(b.month) || !Number.isInteger(b.employee_id) || b.employee_id <= 0) return;
  const items = Array.isArray(b.custom_items) ? b.custom_items : b.custom_items == null ? [] : null;
  if (!items || items.some((item) => item && isThirteenth(item.name))) return;
  const year = Number(b.month.slice(0, 4));
  await ready(pool);
  const target = targetOf(await readSettings(pool), year);
  if (!target || target.month !== b.month || target.period !== Number(b.period) || target.skip.includes(b.employee_id)) return;
  if (items.length >= 20) { console.error(`13th month pay: no room on the payslip of employee ${b.employee_id} (20 custom items)`); return; }
  const [[found]] = await pool.query('SELECT COUNT(*) AS n FROM employee_payslips WHERE employee_id = ? AND month = ? AND period = ?', [b.employee_id, b.month, Number(b.period)]);
  if (Number(found.n)) return;
  const row = (await yearOf(pool, year, b.employee_id)).rows[0];
  if (row && row.on_payslip && row.on_payslip.thirteenth_pay > 0) return; // (paid once a year: it is on another payslip already)
  const amount = row && typeof row.final_amount === 'number' ? cents(row.final_amount) : 0;
  if (amount > 0) b.custom_items = [...items, { name: NAME, kind: 'add', amount: pesos(amount) }];
}

// Send: the line on the chosen payroll's payslips that are made already (now), and the payroll remembered for those made
// later. Answers what happened to each person.
async function send(pool, user, year, month, period, skip) {
  await ready(pool);
  const allowed = await sendPayrolls(pool, year);
  if (!allowed.some((p) => p.month === month && p.period === period)) throw refused('Choose a payroll of ' + year + ' whose payday is on or before December 24 (not one that is long past).');
  const found = await yearOf(pool, year), settings = await readSettings(pool), out = { now: [], later: [], skipped: [], already: [], none: [] };
  let db = null;
  try {
    db = await pool.getConnection();
    await db.beginTransaction();
    for (const row of found.rows) {
      const id = Number(row.employee_id), amount = typeof row.final_amount === 'number' ? cents(row.final_amount) : 0;
      if (skip.includes(id)) { out.skipped.push(row.name); continue; }
      if (row.on_payslip && row.on_payslip.thirteenth_pay > 0) { out.already.push(row.name); continue; }
      if (amount <= 0) { out.none.push(row.name); continue; }
      const [[slip]] = await db.query('SELECT custom_items, custom_pay FROM employee_payslips WHERE employee_id = ? AND month = ? AND period = ? FOR UPDATE', [id, month, period]);
      if (!slip) { out.later.push(row.name); continue; }
      const items = itemsOf(slip);
      if (items.some((item) => item && isThirteenth(item.name))) { out.already.push(row.name); continue; }
      if (items.length >= 20) { out.skipped.push(row.name + ' (no room on the payslip)'); continue; }
      items.push({ name: NAME, kind: 'add', amount: pesos(amount) });
      await db.query('UPDATE employee_payslips SET custom_items = ?, custom_pay = ? WHERE employee_id = ? AND month = ? AND period = ?', [JSON.stringify(items), pesos(cents(slip.custom_pay) + amount), id, month, period]);
      out.now.push(row.name);
    }
    settings.sent[String(year)] = { month, period, skip, at: new Date().toISOString(), by: String(user.name || user.username || '').slice(0, 120) };
    await writeSettings(db, settings, user);
    await db.commit();
  } catch (error) { if (db) await db.rollback().catch(() => {}); throw error; } finally { if (db) db.release(); }
  return out;
}

function registerThirteenthMonth(app, getPool) {
  const start = (req, res, saving) => {
    const user = identity(req);
    if (!user || user.role !== 'admin') { res.status(403).json({ message: 'Sign in as an admin to see the 13th month pay.' }); return null; }
    if (saving && user.developer) { res.status(403).json({ message: 'A developer account can only view. Ask the admin to make changes.' }); return null; }
    const pool = getPool();
    if (!pool) { res.status(503).json({ message: 'The database is not connected yet. Try again in a moment.' }); return null; }
    return { user, pool };
  };
  const fail = (res, error, what) => { if (error.status === 400) return res.status(400).json({ message: error.message }); console.error('13th month pay:', error.message); res.status(503).json({ message: `The 13th month pay could not be ${what}. Try again in a moment.` }); };

  // the year, with the payrolls it can be sent on
  const answer = async (pool, year, extra = {}) => ({ ...(await yearOf(pool, year)), send_payrolls: await sendPayrolls(pool, year), ...extra });

  app.get('/api/payroll/thirteenth-month', async (req, res) => {
    const ctx = start(req, res, false); if (!ctx) return;
    try {
      const year = req.query && req.query.year !== undefined ? readYear(req.query.year) : thisYear();
      res.set('Cache-Control', 'no-store').json(await answer(ctx.pool, year));
    } catch (error) { fail(res, error, 'worked out'); }
  });

  // the switch: the December 15th payroll adds it by itself (on) or not (off)
  app.put('/api/payroll/thirteenth-month/settings', async (req, res) => {
    const ctx = start(req, res, true); if (!ctx) return;
    try {
      const body = req.body || {}, year = body.year !== undefined ? readYear(body.year) : thisYear();
      if (typeof body.auto !== 'boolean') throw refused('Choose on or off.');
      await ready(ctx.pool);
      const settings = await readSettings(ctx.pool); settings.auto = body.auto;
      await writeSettings(ctx.pool, settings, ctx.user);
      res.set('Cache-Control', 'no-store').json(await answer(ctx.pool, year));
    } catch (error) { fail(res, error, 'saved'); }
  });

  // send it: { year, month, period, skip: [employee ids left out] }
  app.post('/api/payroll/thirteenth-month/send', async (req, res) => {
    const ctx = start(req, res, true); if (!ctx) return;
    try {
      const body = req.body || {}, year = readYear(body.year), month = String(body.month || ''), period = Number(body.period);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || !month.startsWith(`${year}-`) || ![1, 2].includes(period)) throw refused('Choose the payroll to send it on.');
      const skip = Array.isArray(body.skip) ? [...new Set(body.skip.map(Number).filter((id) => Number.isInteger(id) && id > 0))] : [];
      if (skip.length > 1000) throw refused('Leave out at most 1,000 people.');
      const result = await send(ctx.pool, ctx.user, year, month, period, skip);
      res.set('Cache-Control', 'no-store').json(await answer(ctx.pool, year, { sent: result }));
    } catch (error) { fail(res, error, 'sent'); }
  });

  app.put('/api/payroll/thirteenth-month', async (req, res) => {
    const ctx = start(req, res, true); if (!ctx) return;
    let connection = null;
    try {
      const body = req.body || {}, year = readYear(body.year);
      if (!Array.isArray(body.rows) || !body.rows.length) throw refused('There is nothing to save.');
      if (body.rows.length > 1000) throw refused('Save at most 1,000 people at a time.');
      const changes = new Map();
      for (const item of body.rows) {
        const id = Number(item && item.employee_id);
        if (!Number.isInteger(id) || id <= 0) throw refused('Choose who each amount is for.');
        // (count_from left out of a row = kept as it is)
        changes.set(id, { before: readPesos(item.before_pay, 'the basic pay before the HRIS'), amount: readPesos(item.amount, 'the 13th month pay'), from: item.count_from === undefined ? undefined : readDay(item.count_from, year) });
      }
      await ready(ctx.pool);
      const ids = [...changes.keys()];
      const [found] = await ctx.pool.query('SELECT id FROM users WHERE id IN (?) AND is_developer = 0', [ids]);
      if (found.length !== ids.length) throw refused('One of these accounts is no longer there. Open the window again.');
      const [old] = await ctx.pool.query("SELECT employee_id, before_pay, amount, DATE_FORMAT(count_from, '%Y-%m-%d') AS count_from FROM thirteenth_month WHERE year = ? AND employee_id IN (?)", [year, ids]);
      const was = new Map(old.map((row) => [Number(row.employee_id), row]));
      const same = (a, b) => (a === null ? b === null || b === undefined : b !== null && b !== undefined && a === cents(b));
      const by = String(ctx.user.name || ctx.user.username || '').slice(0, 120);
      connection = await ctx.pool.getConnection();
      await connection.beginTransaction();
      for (const [id, change] of changes) {
        const row = was.get(id), from = change.from === undefined ? (row && row.count_from) || null : change.from;
        const empty = change.before === null && change.amount === null && from === null;
        if (row ? same(change.before, row.before_pay) && same(change.amount, row.amount) && from === (row.count_from || null) : empty) continue; // (unchanged)
        if (empty) { await connection.query('DELETE FROM thirteenth_month WHERE employee_id = ? AND year = ?', [id, year]); continue; }
        await connection.query('INSERT INTO thirteenth_month (employee_id, year, before_pay, amount, count_from, updated_by, updated_by_name) VALUES (?, ?, ?, ?, ?, ?, ?) '
          + 'ON DUPLICATE KEY UPDATE before_pay = VALUES(before_pay), amount = VALUES(amount), count_from = VALUES(count_from), updated_by = VALUES(updated_by), updated_by_name = VALUES(updated_by_name)',
          [id, year, change.before === null ? null : pesos(change.before), change.amount === null ? null : pesos(change.amount), from, ctx.user.id, by]);
      }
      await connection.commit();
      connection.release(); connection = null;
      res.set('Cache-Control', 'no-store').json(await answer(ctx.pool, year));
    } catch (error) {
      if (connection) { await connection.rollback().catch(() => {}); connection.release(); }
      fail(res, error, 'saved');
    }
  });
}

module.exports = { registerThirteenthMonth, yearOf, onNewPayslip, thirteenthIn, isThirteenth };
