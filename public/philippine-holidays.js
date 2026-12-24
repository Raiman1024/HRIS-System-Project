/* Verified nationwide 2026 and 2027 dates, and Quezon City's Quezon Day from 2027. Add future years only after their
proclamations. Sources: https://lawphil.net/executive/proc/proc2025/proc_1006_2025.html
https://pco.gov.ph/news_releases/palace-declares-march-20-regular-holiday-nationwide-for-eidl-fitr/
https://pco.gov.ph/news_releases/palace-declares-may-27-as-a-regular-holiday-for-eidl-adha-observance/
2027 (owner asked 2026-10-19: the holidays of Metro Manila, Quezon City): Proclamation No. 1427, signed 8 Sept 2026,
https://pco.gov.ph/news_releases/pbbm-declares-2027-regular-and-special-holidays/ - Eid'l Fitr and Eid'l Adha 2027
come by separate proclamations: add them when declared (or admin adds them with Pay setup's "Add holiday").
Quezon Day, August 19: a non-working holiday in Quezon City every year by Republic Act No. 6741 (1989), a working day
elsewhere - add it with each new year's list. (Quezon City's founding anniversary, October 12, is not a day off in
recent years: admin adds it with "Add holiday" in a year it is declared.)
*/
// Browsers get window.PhilippineHolidays as before; Node (payslip-attendance.js) can require() the same list.
(function (root, holidays) {
  if (typeof module !== 'undefined' && module.exports) module.exports = holidays;
  else root.PhilippineHolidays = holidays;
})(typeof window !== 'undefined' ? window : globalThis, {
  "2026-01-01": {
    "name": "New Year's Day",
    "type": "regular",
    "nonWorking": true
  },
  "2026-02-17": {
    "name": "Chinese New Year",
    "type": "special",
    "nonWorking": true
  },
  "2026-02-25": {
    "name": "EDSA People Power Anniversary",
    "type": "working",
    "nonWorking": false
  },
  "2026-03-20": {
    "name": "Eid’l Fitr",
    "type": "regular",
    "nonWorking": true
  },
  "2026-04-02": {
    "name": "Maundy Thursday",
    "type": "regular",
    "nonWorking": true
  },
  "2026-04-03": {
    "name": "Good Friday",
    "type": "regular",
    "nonWorking": true
  },
  "2026-04-04": {
    "name": "Black Saturday",
    "type": "special",
    "nonWorking": true
  },
  "2026-04-09": {
    "name": "Araw ng Kagitingan",
    "type": "regular",
    "nonWorking": true
  },
  "2026-05-01": {
    "name": "Labor Day",
    "type": "regular",
    "nonWorking": true
  },
  "2026-05-27": {
    "name": "Eid’l Adha",
    "type": "regular",
    "nonWorking": true
  },
  "2026-06-12": {
    "name": "Independence Day",
    "type": "regular",
    "nonWorking": true
  },
  "2026-08-21": {
    "name": "Ninoy Aquino Day",
    "type": "special",
    "nonWorking": true
  },
  "2026-08-31": {
    "name": "National Heroes Day",
    "type": "regular",
    "nonWorking": true
  },
  "2026-11-01": {
    "name": "All Saints’ Day",
    "type": "special",
    "nonWorking": true
  },
  "2026-11-02": {
    "name": "All Souls’ Day",
    "type": "special",
    "nonWorking": true
  },
  "2026-11-30": {
    "name": "Bonifacio Day",
    "type": "regular",
    "nonWorking": true
  },
  "2026-12-08": {
    "name": "Immaculate Conception",
    "type": "special",
    "nonWorking": true
  },
  "2026-12-24": {
    "name": "Christmas Eve",
    "type": "special",
    "nonWorking": true
  },
  "2026-12-25": {
    "name": "Christmas Day",
    "type": "regular",
    "nonWorking": true
  },
  "2026-12-30": {
    "name": "Rizal Day",
    "type": "regular",
    "nonWorking": true
  },
  "2026-12-31": {
    "name": "Last Day of the Year",
    "type": "special",
    "nonWorking": true
  },
  "2027-01-01": {
    "name": "New Year's Day",
    "type": "regular",
    "nonWorking": true
  },
  "2027-02-06": {
    "name": "Chinese New Year",
    "type": "special",
    "nonWorking": true
  },
  "2027-02-25": {
    "name": "EDSA People Power Anniversary",
    "type": "working",
    "nonWorking": false
  },
  "2027-03-25": {
    "name": "Maundy Thursday",
    "type": "regular",
    "nonWorking": true
  },
  "2027-03-26": {
    "name": "Good Friday",
    "type": "regular",
    "nonWorking": true
  },
  "2027-03-27": {
    "name": "Black Saturday",
    "type": "special",
    "nonWorking": true
  },
  "2027-04-09": {
    "name": "Araw ng Kagitingan",
    "type": "regular",
    "nonWorking": true
  },
  "2027-05-01": {
    "name": "Labor Day",
    "type": "regular",
    "nonWorking": true
  },
  "2027-06-12": {
    "name": "Independence Day",
    "type": "regular",
    "nonWorking": true
  },
  "2027-08-19": {
    "name": "Quezon Day (Quezon City)",
    "type": "special",
    "nonWorking": true
  },
  "2027-08-21": {
    "name": "Ninoy Aquino Day",
    "type": "special",
    "nonWorking": true
  },
  "2027-08-30": {
    "name": "National Heroes Day",
    "type": "regular",
    "nonWorking": true
  },
  "2027-11-01": {
    "name": "All Saints’ Day",
    "type": "special",
    "nonWorking": true
  },
  "2027-11-02": {
    "name": "All Souls’ Day",
    "type": "special",
    "nonWorking": true
  },
  "2027-11-30": {
    "name": "Bonifacio Day",
    "type": "regular",
    "nonWorking": true
  },
  "2027-12-08": {
    "name": "Immaculate Conception",
    "type": "special",
    "nonWorking": true
  },
  "2027-12-24": {
    "name": "Christmas Eve",
    "type": "special",
    "nonWorking": true
  },
  "2027-12-25": {
    "name": "Christmas Day",
    "type": "regular",
    "nonWorking": true
  },
  "2027-12-30": {
    "name": "Rizal Day",
    "type": "regular",
    "nonWorking": true
  },
  "2027-12-31": {
    "name": "Last Day of the Year",
    "type": "special",
    "nonWorking": true
  }
});
