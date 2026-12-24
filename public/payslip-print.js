// Print payslips (owner asked 2026-10-13: "print the payslip of the employee in the 1 bond pape A4 sized is 4 payslip of
// the employee can occupied of that"; chosen: four DIFFERENT employees on each sheet, a button on the Payroll page).
// The button beside Pay setup, Pay schedule and Payroll history opens a window: choose the payroll, tick who to print,
// see the sheets, Print. Each A4 sheet holds four payslips - two across, two down - with dashed lines to cut along.
// A printed payslip looks like the payslip on the employee's phone, made compact (owner asked 2026-10-13) - since
// 2026-10-21 drawn simply, to use little ink: dark text and thin lines on white, a thin purple line ("Simple, little
// ink" in PAPER_CSS) - with the
// lines of the payslip on screen (PayslipPreview.lines in payslips.js) and the type made as small as it takes to fit its
// quarter of the sheet. Web only: the button is not shown on phones.
// The window (redesigned 2026-10-16, owner: "make it modern and professional and easy to understand"): two numbered
// steps - 1 the payroll (a month switch and the 15th / 30th payroll tabs of the Payroll page), 2 who to print - the
// preview, and a footer saying what will print and how to set the printer. The printed sheets did not change.
// Styles: payslip-print.css for the button and the window; the paper's own are below (PAPER_CSS).
// It only reads: nothing is saved or changed by printing.
(() => {
  const dialog = document.getElementById('payslipPrintDialog'), opener = document.querySelector('[data-panel="payslipPrintDialog"]');
  if (!dialog || !opener) return;
  const body = dialog.querySelector('[data-ppr-body]');
  const PER_SHEET = 4, SHEET_PX = 210 * 96 / 25.4, SHEET_PX_TALL = 297 * 96 / 25.4; // an A4 sheet is 210 × 297 mm
  // points: a payslip is set in TYPE_NORMAL. One with many lines gets smaller type until it fits; a short one (no government
  // contributions, few lines) gets larger type, up to TYPE_MAX, so that it fills its quarter of the sheet
  const TYPE_NORMAL = 8, TYPE_MAX = 10, TYPE_MIN = 5, TYPE_STEP = 0.2, TYPE_FINE = 0.05;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const peso = (v) => new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(Math.round((Number(v) || 0) * 100) / 100 || 0);
  const plain = (v) => new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(v) || 0);
  const nameOf = (emp) => String(emp.full_name || emp.username || 'Employee').trim();
  const many = (n, one, more) => n + ' ' + (n === 1 || n === 0.5 ? one : more);
  const keyOf = (slip) => slip.month + '|' + (Number(slip.period) === 2 ? 2 : 1);
  const monthWord = (month) => { const d = new Date(month + '-01T00:00:00Z'); return isNaN(d) ? month : d.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', year: 'numeric' }); };
  const getJson = (url) => fetch(url, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('unavailable'))));

  // people: [{emp, slips: Map(payroll -> payslip), dates}], payrolls: [{key, month, period, count}] newest first,
  // ticked: who is printed, per payroll (everyone with a payslip to begin with)
  // wide: the preview zoomed in (one sheet as wide as the window) instead of whole sheets
  // shown: the payroll on screen ({month, period}), so a change of tab can slide the highlight across
  const state = { turn: 0, people: [], payrolls: [], chosen: '', ticked: new Map(), missed: 0, wide: false, shown: null };
  // The sheets are paper: white, dark ink, the same in every theme. So they are closed off from the page's own styles
  // (shadow roots) and carry these - real sizes, in millimetres; a payslip's sizes all follow its type size (em).
  const PAPER_CSS = `
.ppr-sheet {
  all: initial; position: relative; display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; box-sizing: border-box; width: 210mm; height: 297mm; margin: 0; overflow: hidden;
  background: #fff; color: #172033; color-scheme: light; font-family: Inter, "Segoe UI", system-ui, -apple-system, Arial, sans-serif; font-style: normal; font-weight: 400; letter-spacing: 0; text-align: left;
  -webkit-print-color-adjust: exact; print-color-adjust: exact;
}
.ppr-sheet *, .ppr-sheet *::before, .ppr-sheet *::after { box-sizing: border-box; }
.ppr-sheet .ppr-cut { position: absolute; z-index: 1; display: block; color: #8b94a5; pointer-events: none; }
.ppr-sheet .ppr-cut.is-v { top: 0; bottom: 0; left: 50%; border-left: .25mm dashed #9aa3b3; }
.ppr-sheet .ppr-cut.is-h { top: 50%; right: 0; left: 0; border-top: .25mm dashed #9aa3b3; }
.ppr-sheet .ppr-cut svg { position: absolute; width: 3.6mm; height: 3.6mm; background: #fff; }
.ppr-sheet .ppr-cut.is-v svg { top: 1mm; left: -1.9mm; transform: rotate(90deg); }
.ppr-sheet .ppr-cut.is-h svg { top: -1.9mm; left: 1mm; }
/* a payslip: the payslip of the phone, made compact. Every size follows the payslip's type size (em). */
/* (3mm of white around it: about the least a printer still prints at the sheet's edge; owner asked 2026-10-14 for less than 5mm) */
.ppr-sheet .ppr-slip { min-width: 0; min-height: 0; margin: 0; padding: 3mm; overflow: hidden; }
.ppr-sheet .ppr-slip-in { display: flex; flex-direction: column; justify-content: space-between; gap: .55em; height: 100%; overflow: hidden; font-size: 8pt; line-height: 1.3; }
.ppr-sheet :is(h5, p, ul, li, dl, dt, dd, header, footer, section, strong, small, b, em, span, i, table, thead, tbody, tfoot, tr, th, td) { margin: 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; letter-spacing: inherit; text-align: inherit; text-transform: none; }
.ppr-sheet svg { display: block; fill: none; stroke: currentColor; stroke-width: 2.1; stroke-linecap: round; stroke-linejoin: round; }
/* the header: the payroll, the take-home pay */
.ppr-sheet .ppr-hero { display: grid; flex: none; gap: .5em; padding: .7em 1.05em .85em; overflow: hidden; border-radius: 1em; color: #fff;
  background: radial-gradient(circle at 92% 115%, #ffffff24 0 7em, transparent 7.05em), radial-gradient(circle at 78% 130%, #ffffff14 0 11em, transparent 11.05em), linear-gradient(90deg, #0f1e3d 0%, #12306a 55%, #0f5f6b 100%); }
.ppr-sheet .ppr-hero-top { display: flex; align-items: center; justify-content: space-between; gap: 1em; }
.ppr-sheet .ppr-brand { display: flex; align-items: center; gap: .55em; font-size: .8em; font-weight: 800; letter-spacing: .12em; white-space: nowrap; }
/* (the logo straight on the header, no badge - owner asked 2026-10-20; a soft white glow so the dark letters show) */
.ppr-sheet .ppr-logo { display: block; flex: none; }
.ppr-sheet .ppr-logo img { display: block; width: auto; height: 2.1em; filter: drop-shadow(0 0 .3em #ffffffcc); }
.ppr-sheet .ppr-brand b { font-weight: 800; letter-spacing: 0; }
.ppr-sheet .ppr-tag { flex: none; padding: .22em .8em; border-radius: 99em; background: #ffffff2e; box-shadow: inset 0 0 0 .07em #ffffff3d; font-size: .76em; font-weight: 700; white-space: nowrap; }
.ppr-sheet .ppr-hero-main { display: flex; align-items: flex-end; justify-content: space-between; gap: 1em; }
.ppr-sheet .ppr-when { display: grid; min-width: 0; }
.ppr-sheet .ppr-when strong { font-size: 1.42em; font-weight: 800; letter-spacing: -.01em; line-height: 1.15; }
.ppr-sheet .ppr-when small { color: #ffffffe0; font-size: .84em; font-weight: 600; }
.ppr-sheet .ppr-take { display: grid; flex: none; text-align: right; }
.ppr-sheet .ppr-take strong { font-size: 2.05em; font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: -.02em; line-height: 1.05; white-space: nowrap; }
.ppr-sheet .ppr-take small { color: #ffffffe0; font-size: .84em; font-weight: 600; }
.ppr-sheet .ppr-stats { display: grid; grid-auto-columns: 1fr; grid-auto-flow: column; border-radius: .8em; background: #ffffff1f; box-shadow: inset 0 0 0 .07em #ffffff2e; }
.ppr-sheet .ppr-stats > div { display: grid; min-width: 0; padding: .36em .85em .42em; }
.ppr-sheet .ppr-stats > div + div { border-left: .07em solid #ffffff2e; }
.ppr-sheet .ppr-stats dt { color: #ffffffe0; font-size: .72em; font-weight: 600; white-space: nowrap; }
.ppr-sheet .ppr-stats dd { font-size: .98em; font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ppr-sheet .ppr-open { flex: none; padding: .28em .8em; border-radius: .6em; background: #fff1d2; color: #7d4a00; font-size: .76em; font-weight: 600; }
.ppr-sheet .ppr-open b { font-weight: 800; }
/* the cards */
.ppr-sheet :is(.ppr-person, .ppr-att, .ppr-block, .ppr-sign) { flex: none; min-width: 0; border: .07em solid #dfe4ee; border-radius: .9em; background: #fff; }
.ppr-sheet .ppr-person { display: flex; align-items: center; gap: .75em; padding: .5em .7em; }
.ppr-sheet .ppr-avatar { position: relative; display: grid; place-items: center; flex: none; width: 2.7em; height: 2.7em; overflow: hidden; border-radius: .85em; background: linear-gradient(120deg, #1e40af 0%, #0d9488 55%, #2dd4bf 100%); color: #fff; }
.ppr-sheet .ppr-avatar b { font-size: .95em; font-weight: 800; }
.ppr-sheet .ppr-avatar img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.ppr-sheet .ppr-who { display: grid; flex: 1 1 auto; min-width: 0; }
.ppr-sheet .ppr-who strong { font-size: 1.12em; font-weight: 800; line-height: 1.2; overflow-wrap: anywhere; }
.ppr-sheet .ppr-who small { color: #6b7a92; font-size: .78em; font-weight: 600; }
.ppr-sheet .ppr-ids { display: grid; flex: none; grid-template-columns: auto auto; gap: .22em; }
.ppr-sheet .ppr-ids > div { display: grid; min-width: 0; padding: .16em .55em .2em; border-radius: .5em; background: #f3f5fb; }
.ppr-sheet .ppr-ids dt { color: #6b7a92; font-size: .52em; font-weight: 700; letter-spacing: .05em; line-height: 1.25; text-transform: uppercase; white-space: nowrap; }
.ppr-sheet .ppr-ids dd { font-size: .74em; font-weight: 700; line-height: 1.25; white-space: nowrap; }
.ppr-sheet .ppr-ids .is-missing dd { color: #6b7a92; font-style: italic; font-weight: 600; }
.ppr-sheet .ppr-att { padding: .45em .65em .55em; }
.ppr-sheet .ppr-att-title { margin-bottom: .4em; color: #6b7a92; font-size: .6em; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; }
.ppr-sheet .ppr-att-title span { margin-left: .5em; padding: .05em .6em; border-radius: 99em; background: #fff1d2; color: #7d4a00; letter-spacing: .04em; }
.ppr-sheet .ppr-tiles { display: grid; grid-auto-columns: 1fr; grid-auto-flow: column; gap: .4em; }
.ppr-sheet .ppr-tile { --k: #0f8a62; --t: #e9f4f1; --e: #0f8a6238; display: grid; gap: .04em; min-width: 0; padding: .28em .55em .32em; border-radius: .65em; background: var(--t); box-shadow: inset 0 0 0 .07em var(--e); }
.ppr-sheet .ppr-tile[data-kind="late"] { --k: #b7791f; --t: #f8f3eb; --e: #b7791f38; }
.ppr-sheet .ppr-tile[data-kind="absent"] { --k: #c8385d; --t: #faedf0; --e: #c8385d38; }
.ppr-sheet .ppr-tile[data-kind="leave"] { --k: #2f6fdc; --t: #ecf2fc; --e: #2f6fdc38; }
.ppr-sheet .ppr-tile[data-kind="sat"] { --k: #2f7fd6; --t: #ecf3fb; --e: #2f7fd638; }
.ppr-sheet .ppr-tile > span { display: flex; align-items: center; gap: .4em; color: #3d4b63; font-size: .66em; font-weight: 700; white-space: nowrap; }
.ppr-sheet .ppr-tile > span i { display: block; flex: none; width: .6em; height: .6em; border-radius: 50%; background: var(--k); }
.ppr-sheet .ppr-tile > b { overflow: hidden; font-size: 1.22em; font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: -.02em; line-height: 1.12; white-space: nowrap; }
.ppr-sheet .ppr-tile > b small { margin-left: .35em; color: #6b7a92; font-size: .52em; font-weight: 600; letter-spacing: 0; }
.ppr-sheet .ppr-tile > em { overflow: hidden; color: var(--k); font-size: .56em; font-weight: 700; line-height: 1.2; text-overflow: ellipsis; white-space: nowrap; }
.ppr-sheet .ppr-cols { display: grid; flex: none; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; gap: .55em; }
.ppr-sheet .ppr-cols.is-one { grid-template-columns: minmax(0, 1fr); }
.ppr-sheet .ppr-col { display: grid; gap: .55em; min-width: 0; }
.ppr-sheet .ppr-block { padding: .5em .7em .55em; }
.ppr-sheet .ppr-block h5 { display: flex; align-items: center; gap: .55em; margin-bottom: .22em; font-size: .98em; font-weight: 800; }
.ppr-sheet .ppr-block h5 i { --k: #0f8a62; display: grid; place-items: center; flex: none; width: 1.65em; height: 1.65em; border-radius: .55em; background: color-mix(in srgb, var(--k) 14%, #fff); color: var(--k); }
.ppr-sheet .ppr-block h5 svg { width: .92em; height: .92em; }
.ppr-sheet .ppr-block[data-k="ded"] h5 i { --k: #c8385d; }
.ppr-sheet .ppr-block[data-k="gov"] h5 i { --k: #2f6fdc; }
.ppr-sheet .ppr-block ul { display: block; list-style: none; }
.ppr-sheet .ppr-block li { display: flex; align-items: baseline; justify-content: space-between; gap: .6em; padding: .2em 0; }
.ppr-sheet .ppr-block li + li { border-top: .07em solid #eceff5; }
.ppr-sheet .ppr-block li span { min-width: 0; color: #3d4b63; font-size: .9em; overflow-wrap: anywhere; }
.ppr-sheet .ppr-block li em { padding: .04em .5em; border-radius: 99em; background: #f3f5fb; color: #6b7a92; font-size: .8em; font-weight: 600; white-space: nowrap; }
.ppr-sheet .ppr-block li b { flex: none; font-size: .9em; font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ppr-sheet .ppr-block[data-k="ded"] li b { color: #c8385d; }
.ppr-sheet .ppr-group { margin-top: .22em; color: #6b7a92; font-size: .58em; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; }
.ppr-sheet .ppr-none { padding: .15em 0; color: #6b7a92; font-size: .88em; }
.ppr-sheet .ppr-sum { display: flex; align-items: baseline; justify-content: space-between; gap: .6em; margin-top: .3em; padding: .36em .6em; border-radius: .6em; background: #e9f4f1; font-size: .88em; font-weight: 700; }
.ppr-sheet .ppr-sum b { color: #0f8a62; font-size: 1.1em; font-weight: 800; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ppr-sheet .ppr-block[data-k="ded"] .ppr-sum { background: #faedf0; }
.ppr-sheet .ppr-block[data-k="ded"] .ppr-sum b { color: #c8385d; }
.ppr-sheet .ppr-gov { display: table; width: 100%; border-collapse: collapse; font-size: .86em; }
.ppr-sheet .ppr-gov :is(thead, tbody, tfoot) { display: table-row-group; }
.ppr-sheet .ppr-gov tr { display: table-row; }
.ppr-sheet .ppr-gov :is(th, td) { display: table-cell; padding: .2em 0; font-weight: 700; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
.ppr-sheet .ppr-gov :is(tbody, tfoot) th { color: #3d4b63; font-weight: 400; text-align: left; }
.ppr-sheet .ppr-gov thead span { padding: .06em .65em; border-radius: 99em; background: #f8e7ec; color: #c8385d; font-size: .8em; font-weight: 700; }
.ppr-sheet .ppr-gov thead th[data-share="er"] span { background: #e6eefb; color: #2f6fdc; }
.ppr-sheet .ppr-gov td[data-share="er"] { color: #2f6fdc; }
.ppr-sheet .ppr-gov tbody tr + tr :is(th, td) { border-top: .07em solid #eceff5; }
.ppr-sheet .ppr-gov tfoot :is(th, td) { padding-top: .28em; border-top: .07em solid #d5dbe8; font-weight: 800; }
.ppr-sheet .ppr-gov tfoot th { color: #172033; }
/* gross - deductions = take-home */
.ppr-sheet .ppr-net { display: flex; align-items: center; justify-content: space-between; flex: none; gap: 1em; padding: .45em .85em; border: .07em solid #b9e3dd; border-radius: .9em; background: #f2faf8; }
.ppr-sheet .ppr-net dl { display: grid; gap: .04em; font-size: .78em; }
.ppr-sheet .ppr-net dl > div { display: flex; justify-content: space-between; gap: 1em; }
.ppr-sheet .ppr-net dt { color: #3d4b63; }
.ppr-sheet .ppr-net dd { font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
.ppr-sheet .ppr-net dd[data-k="ded"] { color: #c8385d; }
.ppr-sheet .ppr-net-main { display: flex; align-items: baseline; gap: .9em; }
.ppr-sheet .ppr-net-main span { font-size: .95em; font-weight: 800; }
.ppr-sheet .ppr-net-main strong { color: #0f766e; font-size: 1.6em; font-weight: 800; font-variant-numeric: tabular-nums; letter-spacing: -.02em; line-height: 1.1; white-space: nowrap; }
.ppr-sheet .ppr-net.is-negative .ppr-net-main strong { color: #c8385d; }
.ppr-sheet .ppr-note { display: -webkit-box; flex: none; overflow: hidden; padding: .3em .8em; border-radius: .6em; background: #eef8f6; color: #3d4b63; font-size: .78em; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.ppr-sheet .ppr-note b { margin-right: .4em; color: #0f766e; font-weight: 800; }
/* the signature: the foot of the payslip (owner asked 2026-10-14 for a bigger signature: the box was 2.7em tall; and to
   remove the "Issued by ... · Updated ..." line that was under it) */
.ppr-sheet .ppr-sign { display: grid; grid-template-columns: 1.75fr 1fr; gap: .25em .8em; padding: .5em .7em .4em; }
.ppr-sheet .ppr-pad { position: relative; display: grid; place-items: center; height: 4.4em; overflow: hidden; border: .07em dashed #9fd8cf; border-radius: .6em; background: #f6fbfa; }
.ppr-sheet .ppr-pad::after { content: ''; position: absolute; right: .8em; bottom: .55em; left: 1.7em; border-top: .07em solid #8d95ab; }
.ppr-sheet .ppr-pad > i { position: absolute; bottom: .22em; left: .65em; color: #8d95ab; font-size: .8em; font-weight: 700; }
.ppr-sheet .ppr-pad.is-date::after { left: .8em; }
.ppr-sheet .ppr-pad img { position: relative; z-index: 1; max-width: 92%; height: 4em; object-fit: contain; }
.ppr-sheet .ppr-pad > b { position: relative; z-index: 1; padding-bottom: .5em; font-size: .86em; font-weight: 700; white-space: nowrap; }
.ppr-sheet .ppr-sign-cap { display: flex; align-items: center; gap: .45em; min-width: 0; color: #6b7a92; font-size: .64em; font-weight: 600; white-space: nowrap; }
.ppr-sheet .ppr-sign-cap svg { flex: none; width: 1.2em; height: 1.2em; color: #0f766e; }
.ppr-sheet .ppr-sign-cap em { margin-left: auto; padding: .08em .7em; border-radius: 99em; background: #fdf1dc; color: #a2620b; font-weight: 700; }
.ppr-sheet .ppr-sign-cap em[data-state="signed"] { background: #e3f5ee; color: #0f8a62; }
/* ===== Simple, little ink (2026-10-21) =====
   Owner asked: "in the print payslips can you make the print preview design simple and not wasted inks?", and chose
   "Simple with a thin colour line": white paper, dark text, thin grey lines between the parts and no filled boxes; the only
   colour is a thin purple line under the header, the take-home amount and the section titles. The logo with its dark
   lettering (for white paper), a little smaller; no picture or initials beside the name. What a payslip says, its order
   and the type that fits its quarter are as before. */
.ppr-sheet { color: #1f2937; }
/* (the parts together from the top, the signature lines at the foot - the room between them is for a pen) */
.ppr-sheet .ppr-slip-in { justify-content: flex-start; gap: .85em; }
.ppr-sheet .ppr-slip-in > .ppr-sign { margin-top: auto; }
.ppr-sheet .ppr-hero { gap: .35em; padding: 0 0 .5em; border-bottom: .5mm solid #0f766e; border-radius: 0; background: none; color: #1f2937; }
.ppr-sheet .ppr-brand { color: #1f2937; }
.ppr-sheet .ppr-logo img { height: 1.9em; filter: none; }
.ppr-sheet .ppr-tag { padding: 0; border-radius: 0; background: none; box-shadow: none; color: #6b7280; }
.ppr-sheet :is(.ppr-when, .ppr-take) small { color: #6b7280; }
.ppr-sheet .ppr-take strong { color: #0f766e; }
.ppr-sheet .ppr-stats { border-radius: 0; background: none; box-shadow: none; }
.ppr-sheet .ppr-stats > div { padding: 0 .85em 0 0; }
.ppr-sheet .ppr-stats > div + div { padding-left: .85em; border-left: .07em solid #d1d5db; }
.ppr-sheet .ppr-stats dt { color: #6b7280; }
.ppr-sheet .ppr-open { padding: .15em 0 .3em; border-bottom: .07em dashed #9ca3af; border-radius: 0; background: none; color: #1f2937; }
/* the parts: no boxes, no fills; a thin grey line above each */
.ppr-sheet :is(.ppr-person, .ppr-att, .ppr-block, .ppr-sign) { border: 0; border-radius: 0; background: none; }
.ppr-sheet .ppr-person { padding: 0; }
.ppr-sheet .ppr-avatar { display: none; }
.ppr-sheet .ppr-who small { color: #6b7280; }
.ppr-sheet .ppr-ids > div { padding: 0 0 0 .55em; border-left: .07em solid #d1d5db; border-radius: 0; background: none; }
.ppr-sheet .ppr-ids dt, .ppr-sheet .ppr-ids .is-missing dd { color: #6b7280; }
.ppr-sheet .ppr-att { padding: .45em 0 0; border-top: .07em solid #d1d5db; }
.ppr-sheet .ppr-att-title, .ppr-sheet .ppr-att-title span { color: #6b7280; }
.ppr-sheet .ppr-att-title span { padding: 0; background: none; }
.ppr-sheet .ppr-tile { padding: 0 .55em; border-radius: 0; background: none; box-shadow: none; }
.ppr-sheet .ppr-tile:first-child { padding-left: 0; }
.ppr-sheet .ppr-tile + .ppr-tile { border-left: .07em solid #d1d5db; }
.ppr-sheet .ppr-tile > span, .ppr-sheet .ppr-tile > em { color: #6b7280; }
.ppr-sheet .ppr-tile > span i { display: none; }
.ppr-sheet .ppr-cols { column-gap: 1.2em; padding-top: .45em; border-top: .07em solid #d1d5db; }
.ppr-sheet .ppr-block { padding: 0; }
.ppr-sheet .ppr-block h5 { margin-bottom: .15em; color: #0f766e; font-size: .78em; letter-spacing: .08em; text-transform: uppercase; }
.ppr-sheet .ppr-block h5 i { display: none; }
.ppr-sheet .ppr-block li + li { border-top-color: #eceef2; }
.ppr-sheet .ppr-block li span { color: #374151; }
.ppr-sheet .ppr-block li em { padding: 0; background: none; color: #6b7280; }
.ppr-sheet .ppr-block[data-k="ded"] li b { color: #1f2937; }
.ppr-sheet .ppr-group { color: #6b7280; }
.ppr-sheet .ppr-sum, .ppr-sheet .ppr-block[data-k="ded"] .ppr-sum { padding: .3em 0 0; border-top: .07em solid #9ca3af; border-radius: 0; background: none; }
.ppr-sheet .ppr-sum b, .ppr-sheet .ppr-block[data-k="ded"] .ppr-sum b { color: #1f2937; }
.ppr-sheet .ppr-gov thead span, .ppr-sheet .ppr-gov thead th[data-share="er"] span { padding: 0; background: none; color: #6b7280; }
.ppr-sheet .ppr-gov td[data-share="er"] { color: #1f2937; }
.ppr-sheet .ppr-gov :is(tbody, tfoot) th { color: #374151; }
/* gross - deductions = take-home, between two lines */
.ppr-sheet .ppr-net { padding: .35em 0; border: 0; border-top: .07em solid #9ca3af; border-bottom: .07em solid #9ca3af; border-radius: 0; background: none; }
.ppr-sheet .ppr-net dt { color: #6b7280; }
.ppr-sheet .ppr-net dd[data-k="ded"] { color: #1f2937; }
.ppr-sheet .ppr-net-main strong { color: #0f766e; }
.ppr-sheet .ppr-note { padding: .1em 0 .1em .6em; border-left: .5mm solid #d1d5db; border-radius: 0; background: none; color: #374151; }
.ppr-sheet .ppr-note b { color: #1f2937; }
/* the signature: lines to sign and date on, no boxes */
.ppr-sheet .ppr-sign { padding: 0; }
.ppr-sheet .ppr-pad { border: 0; border-radius: 0; background: none; }
.ppr-sheet .ppr-pad::after { right: 0; left: 1.3em; border-top-color: #6b7280; }
.ppr-sheet .ppr-pad.is-date::after { left: 0; }
.ppr-sheet .ppr-pad > i { left: 0; color: #6b7280; }
.ppr-sheet .ppr-sign-cap { color: #6b7280; }
.ppr-sheet .ppr-sign-cap svg { display: none; }
.ppr-sheet .ppr-sign-cap em, .ppr-sheet .ppr-sign-cap em[data-state="signed"] { padding: 0; background: none; color: #6b7280; }
/* ===== Earnings green, Deductions red (2026-10-21) =====
   Owner asked: "can you make the earnings green and the deduction is red". As on the phone payslip: the Earnings title and
   its gross in green; the Deductions title, its amounts and its total in red, and the total deductions on the take-home
   line. Text only - no filled boxes. */
.ppr-sheet .ppr-block[data-k="earn"] h5, .ppr-sheet .ppr-block[data-k="earn"] .ppr-sum b { color: #0f8a62; }
.ppr-sheet .ppr-block[data-k="ded"] h5, .ppr-sheet .ppr-block[data-k="ded"] li b, .ppr-sheet .ppr-block[data-k="ded"] .ppr-sum b { color: #c8385d; }
.ppr-sheet .ppr-net dd[data-k="ded"] { color: #c8385d; }
@media print {
  .ppr-sheet { height: 296.6mm; break-after: page; break-inside: avoid; page-break-after: always; page-break-inside: avoid; }
  .ppr-sheet:last-child { break-after: auto; page-break-after: auto; }
}
`;
  const dropPicture = (event) => { if (event.target instanceof HTMLImageElement) event.target.remove(); }; // (a signature that cannot load leaves its line empty)
  const closedOff = (host, html) => { const inside = host.shadowRoot || host.attachShadow({ mode: 'open' }); inside.innerHTML = '<style>' + PAPER_CSS + '</style>' + html; inside.addEventListener('error', dropPicture, true); return inside; };
  // the sheets that go to the printer live outside the window, at the end of the page
  let root = document.getElementById('payslipPrintRoot');
  if (!root) { root = document.createElement('div'); root.id = 'payslipPrintRoot'; root.setAttribute('aria-hidden', 'true'); document.body.append(root); }
  const paper = closedOff(root, '<div class="ppr-paper"></div>').querySelector('.ppr-paper');

  const entries = () => state.people.filter((person) => person.slips.has(state.chosen)).map((person) => ({ ...person, slip: person.slips.get(state.chosen) }));
  const tickedSet = () => { if (!state.ticked.has(state.chosen)) state.ticked.set(state.chosen, new Set(entries().map((entry) => String(entry.emp.id)))); return state.ticked.get(state.chosen); };
  const printed = () => { const set = tickedSet(); return entries().filter((entry) => set.has(String(entry.emp.id))); };
  const signWord = (lines) => ({ open: 'Not final yet', signed: 'Signed', changed: 'Sign again' }[lines.sign.state] || 'Not signed yet');
  // the payroll: the months that have payslips (newest first) and in each the 15th and the 30th payroll, named and
  // numbered as on the Payroll page (February's second payroll is the end-of-month one, on its last day)
  const monthsOf = () => [...new Set(state.payrolls.map((payroll) => payroll.month))];
  const payrollAt = (month, period) => state.payrolls.find((payroll) => payroll.month === month && payroll.period === period);
  const isFebruary = (month) => Number(String(month).slice(5, 7)) === 2;
  const payrollName = (period, month) => (period === 1 ? '15th payroll' : isFebruary(month) ? 'End-of-month payroll' : '30th payroll');
  const tileOf = (period, month) => (period === 1 ? '15' : isFebruary(month) ? String(new Date(Date.UTC(Number(String(month).slice(0, 4)), 2, 0)).getUTCDate()) : '30');
  const initialsOf = (name) => name.split(/\s+/).filter(Boolean).map((word) => word[0]).slice(0, 2).join('').toUpperCase();
  const SVG = (paths, width = 2.2) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
  const ICONS = { left: SVG('<path d="m15 6-6 6 6 6"/>', 2.4), right: SVG('<path d="m9 6 6 6-6 6"/>', 2.4), sheet: SVG('<rect x="5" y="3" width="14" height="18" rx="2.2"/><path d="M12 3v18M5 12h14" stroke-dasharray="2 2.2"/>', 2),
    printer: SVG('<path d="M7 8V3.5h10V8"/><rect x="3.5" y="8" width="17" height="9" rx="2.5"/><path d="M7 14h10v6.5H7z"/>', 2.1), tick: SVG('<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m8.5 12 2.5 2.5 4.5-5"/>', 2) };

  // One payslip, a quarter of the sheet: the payslip an employee sees on their phone (owner asked 2026-10-13: "what i want
  // here is the same on the preview on the mobile phone"; chose it shortened so four still fit a sheet) - the purple header
  // with the take-home pay and how it splits, the employee with their government numbers, the attendance boxes, Earnings
  // and Government contributions beside Deductions (as on a wide screen), gross - deductions = take-home, the signature.
  const ICON = { up: '<svg viewBox="0 0 24 24"><path d="M7 17 17 7M9 7h8v8"/></svg>', down: '<svg viewBox="0 0 24 24"><path d="M17 7 7 17M15 17H7V9"/></svg>',
    shield: '<svg viewBox="0 0 24 24"><path d="M12 3 5 6v6c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9V6z"/><path d="m9 12 2 2 4-4"/></svg>', pen: '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>' };
  const CUT = '<svg viewBox="0 0 24 24"><circle cx="6" cy="6" r="2.6"/><circle cx="6" cy="18" r="2.6"/><path d="M8.2 7.6 20 17M8.2 16.4 20 7"/></svg>';
  const minus = (v) => (Math.round((Number(v) || 0) * 100) ? '−' : '') + peso(v);
  function slipHtml(entry) {
    const lines = window.PayslipPreview.lines(entry.slip, entry.dates), emp = entry.emp, name = nameOf(emp);
    const second = lines.period === 2, take = lines.take, gross = lines.gross, ded = lines.deductions;
    // the header (no take-home / deductions bar on paper - owner asked 2026-10-20)
    const stats = [['Gross earnings', peso(gross)], ['Total deductions', minus(ded)]].concat(lines.erSum > 0 ? [['Paid by the company', peso(lines.erSum)]] : []);
    const hero = `<header class="ppr-hero"><div class="ppr-hero-top"><span class="ppr-brand"><span class="ppr-logo"><img src="/logo.png?v=teal-1" alt="HRIS"></span><b>Payslip</b></span><span class="ppr-tag">${second ? '2nd' : '1st'} period</span></div>`
      + `<div class="ppr-hero-main"><div class="ppr-when"><strong>${esc(lines.monthLabel)}</strong><small>${second ? 'Second' : 'First'} pay period${lines.covers ? ' · ' + esc(lines.covers) : ''}</small></div>`
      + `<div class="ppr-take"><strong>${peso(take)}</strong>${lines.payday ? `<small>Payday · ${esc(lines.payday)}</small>` : ''}</div></div>`
      + `<dl class="ppr-stats">${stats.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl></header>`;
    // the employee
    const initials = name.split(/\s+/).filter(Boolean).map((word) => word[0]).slice(0, 2).join('').toUpperCase();
    const photo = typeof emp.profile_image === 'string' ? emp.profile_image.trim() : '', role = String(emp.position || '').trim() /* (as payslips.js: the position only, no department) */, hired = window.PayslipPreview.hired(emp.date_hired);
    const numbers = [['SSS', 'sss'], ['PhilHealth', 'philhealth'], ['TIN', 'tin'], ['Pag-IBIG', 'pagibig']].map(([label, key]) => { const value = String(emp[key] ?? '').trim(), shown = window.GovNumbers ? GovNumbers.tidy(key, value) : value; return `<div${value ? '' : ' class="is-missing"'}><dt>${label} No.</dt><dd>${value ? esc(shown) : 'Not on file'}</dd></div>`; }).join('');
    const person = `<section class="ppr-person"><span class="ppr-avatar"><b>${esc(initials)}</b>${photo ? `<img src="${esc(photo)}" alt="">` : ''}</span><div class="ppr-who"><strong>${esc(name)}</strong><small>${[role ? esc(role) : '', hired ? 'Hired ' + esc(hired) : 'Date hired not on file'].filter(Boolean).join(' · ')}</small></div><dl class="ppr-ids">${numbers}</dl></section>`;
    // attendance this cutoff
    const att = lines.att, tile = (kind, label, value, unit, sub) => `<div class="ppr-tile" data-kind="${kind}"><span><i></i>${label}</span><b>${value}<small>${unit}</small></b>${sub ? `<em>${esc(sub)}</em>` : ''}</div>`;
    const attendance = att ? `<section class="ppr-att"><p class="ppr-att-title">Attendance this cutoff${lines.open ? '<span>so far</span>' : ''}</p><div class="ppr-tiles">`
      + tile('on', 'On time', att.onTime == null ? '—' : att.onTime, att.onTime == null ? '' : att.onTime === 1 ? 'day' : 'days', att.onTime == null ? 'Not recorded' : '')
      + tile('late', 'Late', att.late, att.late === 1 ? 'time' : 'times', att.lateTime)
      + tile('absent', 'Absent', att.absent, att.absent === 1 || att.absent === 0.5 ? 'day' : 'days', '')
      + (att.leave > 0 ? tile('leave', 'On leave', att.leave, att.leave === 1 || att.leave === 0.5 ? 'day' : 'days', '') : '')
      + (lines.sat ? tile('sat', 'Saturdays', lines.sat.paid, 'paid', 'No work') : '')
      + '</div></section>' : '';
    // the cards
    const row = (sign) => ([label, detail, amount]) => `<li><span>${esc(label)}${detail ? ` <em>${esc(detail)}</em>` : ''}</span><b>${sign && Math.round(amount * 100) ? sign : ''}${peso(amount)}</b></li>`;
    const card = (kind, icon, title, inner) => `<section class="ppr-block" data-k="${kind}"><h5><i>${icon}</i>${title}</h5>${inner}</section>`;
    const earnCard = card('earn', ICON.up, 'Earnings', `<ul>${lines.earn.map(row('')).join('')}</ul><p class="ppr-sum"><span>Gross earnings</span><b>${peso(gross)}</b></p>`);
    const govCard = lines.gov.length ? card('gov', ICON.shield, 'Government contributions', '<table class="ppr-gov"><thead><tr><th></th><th data-share="ee"><span>Employee</span></th><th data-share="er"><span>Company</span></th></tr></thead><tbody>'
      + lines.gov.map(([label, ee, er]) => `<tr><th>${esc(label)}</th><td data-share="ee">${peso(ee)}</td><td data-share="er">${peso(er)}</td></tr>`).join('')
      + `</tbody><tfoot><tr><th>Total</th><td data-share="ee">${peso(lines.eeSum)}</td><td data-share="er">${peso(lines.erSum)}</td></tr></tfoot></table>`) : '';
    const grouped = lines.groups.map(([title, rows]) => `<p class="ppr-group">${esc(title)}</p><ul>${rows.map(row('−')).join('')}</ul>`).join('');
    const dedCard = card('ded', ICON.down, 'Deductions', (grouped || '<p class="ppr-none">No deductions this period.</p>') + `<p class="ppr-sum"><span>Total deductions</span><b>${minus(ded)}</b></p>`);
    const summary = `<section class="ppr-net${take < 0 ? ' is-negative' : ''}"><dl><div><dt>Gross earnings</dt><dd>${peso(gross)}</dd></div><div><dt>Total deductions</dt><dd data-k="ded">${minus(ded)}</dd></div></dl><div class="ppr-net-main"><span>Take-home pay</span><strong>${peso(take)}</strong></div></section>`;
    // the signature: the one made in the system and its date, or room for a pen. A payslip not signed yet says nothing
    // (owner asked 2026-10-14 to remove "Not signed yet": on paper it would still say so after a pen signed it)
    const signed = lines.sign.state === 'signed' && lines.sign.id != null, chip = { open: 'Not final yet', signed: 'Signed in the HR system', changed: 'Sign again' }[lines.sign.state] || '';
    const sign = `<section class="ppr-sign"><div class="ppr-pad">${signed ? `<img src="/api/payslips/signature/${encodeURIComponent(lines.sign.id)}" alt="">` : ''}<i>×</i></div><div class="ppr-pad is-date">${signed && lines.sign.at ? `<b>${esc(lines.sign.at.split(',').slice(0, 2).join(','))}</b>` : ''}</div>`
      + `<p class="ppr-sign-cap">${ICON.pen}Employee’s signature${chip ? `<em data-state="${lines.sign.state}">${chip}</em>` : ''}</p><p class="ppr-sign-cap">${signed ? 'Date signed' : 'Date received'}</p></section>`;
    return `<article class="ppr-slip" data-emp="${esc(emp.id)}" data-net="${take}" data-gross="${gross}" data-deductions="${ded}"><div class="ppr-slip-in">` + hero
      + (lines.open ? `<p class="ppr-open"><b>Not final yet</b>${lines.through ? ' · counted through ' + esc(lines.through) : ''} · it still changes until its cutoff ends</p>` : '')
      + person + attendance + `<div class="ppr-cols"><div class="ppr-col">${earnCard}${govCard}</div><div class="ppr-col">${dedCard}</div></div>` + summary
      + (lines.notes ? `<p class="ppr-note"><b>Note from the admin</b>${esc(lines.notes)}</p>` : '') + sign + '</div></article>';
  }
  const sheetHtml = (four) => `<section class="ppr-sheet"><i class="ppr-cut is-v" aria-hidden="true">${CUT}</i><i class="ppr-cut is-h" aria-hidden="true">${CUT}</i>${[0, 1, 2, 3].map((i) => (four[i] ? slipHtml(four[i]) : '<div class="ppr-slip is-empty"></div>')).join('')}</section>`;

  // The shape of a payslip at a type size: how tall each part is, in type sizes (every size on a payslip follows its type
  // size, so a part only gets taller when a line that fitted across wraps), how many parts are cut off at the side, and
  // how tall the payslip is from its first line to its last
  const SPARE = 2; // px kept free under a payslip with larger type: a printed sheet is 0.4 mm shorter than the one measured
  function shapeOf(box, parts, size) {
    const gap = parseFloat(getComputedStyle(box).rowGap) || 0;
    return { tall: parts.map((el) => el.getBoundingClientRect().height / size), cut: parts.filter((el) => el.clientWidth && el.scrollWidth > el.clientWidth + 1).length,
      height: [...box.children].reduce((sum, el) => sum + el.getBoundingClientRect().height, 0) + gap * (box.children.length - 1) };
  }
  // the type of each payslip: as large as fits its quarter (measured on the real-size sheets, which are off screen).
  // Larger than normal (owner asked 2026-10-14: a payslip fills its quarter; without government contributions the rest is
  // made larger) only as far as the payslip keeps its shape: no line wraps that did not, nothing is cut off at the side.
  // What height is still left over is shared out between its parts (justify-content in PAPER_CSS).
  function fit() {
    paper.querySelectorAll('.ppr-slip-in').forEach((box) => {
      const set = (pt) => { box.style.fontSize = pt + 'pt'; return pt; };
      let size = set(TYPE_NORMAL);
      while (box.scrollHeight > box.clientHeight && size > TYPE_MIN) size = set(Math.round((size - TYPE_STEP) * 10) / 10);
      if (size === TYPE_NORMAL) {
        const parts = [...box.querySelectorAll('*')], normal = shapeOf(box, parts, size), at = (step) => Math.round((TYPE_NORMAL + step * TYPE_FINE) * 100) / 100;
        const keeps = (step) => { const now = shapeOf(box, parts, set(at(step))); return now.height <= box.clientHeight - SPARE && now.cut <= normal.cut && now.tall.every((tall, i) => tall <= normal.tall[i] + 0.2); };
        let low = 0, high = Math.round((TYPE_MAX - TYPE_NORMAL) / TYPE_FINE);
        if (high > 0 && keeps(high)) low = high;
        while (high - low > 1) { const mid = (low + high) >> 1; if (keeps(mid)) low = mid; else high = mid; }
        size = set(at(low));
      }
      box.closest('.ppr-slip').dataset.type = String(size);
      box.closest('.ppr-slip').dataset.fits = box.scrollHeight > box.clientHeight ? 'no' : 'yes';
    });
  }
  // the preview: the same sheets, made smaller - whole sheets to begin with (two side by side when that costs little),
  // or zoomed in: one sheet as wide as the window, to read it
  const GAP = 20, ZOOM = { in: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5M11 8v6M8 11h6"/></svg>' };
  function zoomOf(stage) {
    const width = stage.clientWidth - 48, height = stage.clientHeight - 128, across = Math.min(1, width / SHEET_PX);
    if (state.wide) return Math.max(0.2, across);
    const whole = Math.min(across, height / SHEET_PX_TALL), two = (width - GAP) / (2 * SHEET_PX);
    return Math.max(0.2, paper.children.length > 1 && two < whole && two >= whole * 0.8 ? two : whole);
  }
  function drawSheets() {
    const list = printed(), stage = dialog.querySelector('[data-ppr-stage]');
    const sheets = []; for (let i = 0; i < list.length; i += PER_SHEET) sheets.push(list.slice(i, i + PER_SHEET));
    paper.innerHTML = sheets.map(sheetHtml).join('');
    fit();
    if (!stage) return;
    stage.dataset.zoom = state.wide ? 'in' : 'out';
    stage.style.setProperty('--ppr-zoom', String(zoomOf(stage)));
    // the bar over the sheets: what they are, and Whole sheet | Zoom in (a click on a sheet does the same)
    const view = (value, label, on) => `<button type="button" data-ppr-view="${value}" aria-pressed="${on}">${value === 'zoom' ? ZOOM.in : ICONS.sheet}${label}</button>`;
    stage.innerHTML = sheets.length
      ? `<div class="ppr-stage-bar"><div class="ppr-stage-title"><b>Preview</b><small>${many(sheets.length, 'A4 sheet', 'A4 sheets')}, as they will print</small></div><div class="ppr-view" role="group" aria-label="Preview size">${view('whole', 'Whole sheet', !state.wide)}${view('zoom', 'Zoom in', state.wide)}</div></div>`
        + sheets.map((four, i) => `<figure class="ppr-page" data-ppr-page><figcaption><b>Sheet ${i + 1}<span> of ${sheets.length}</span></b><em>${many(four.length, 'payslip', 'payslips')}</em></figcaption><div class="ppr-zoom"></div></figure>`).join('')
      : `<div class="ppr-state is-stage"><i aria-hidden="true">${ICONS.tick}</i><b>No sheets yet</b>Tick at least one employee to see the sheets.</div>`;
    stage.querySelectorAll('.ppr-zoom').forEach((host, i) => closedOff(host, paper.children[i].outerHTML));
    const open = list.filter((entry) => window.PayslipPreview.lines(entry.slip, entry.dates).open).length;
    const summary = dialog.querySelector('[data-ppr-summary]'), button = dialog.querySelector('[data-ppr-print]');
    // (no summary here - owner asked 2026-10-20: only the warning when some of these payslips are not final yet)
    if (summary) summary.innerHTML = list.length && open ? `<em title="Their cutoff has not ended: these payslips can still change">${open} not final yet</em>` : '';
    if (button) { button.disabled = !list.length; const label = button.querySelector('[data-ppr-print-label]'); if (label) label.textContent = list.length ? 'Print ' + many(sheets.length, 'sheet', 'sheets') : 'Print'; }
    const count = dialog.querySelector('[data-ppr-count]'), all = dialog.querySelector('[data-ppr-all]'), total = entries().length;
    if (count) count.textContent = list.length + ' of ' + total;
    if (all) { all.checked = total > 0 && list.length === total; all.indeterminate = list.length > 0 && list.length < total; }
  }

  function draw(focus) {
    if (!state.payrolls.length) { body.innerHTML = '<p class="ppr-state"><b>No payslips yet.</b> Once payslips are made — by the automatic payroll or from Pay setup — they can be printed here.</p>'; paper.innerHTML = ''; return; }
    const chosen = state.payrolls.find((payroll) => payroll.key === state.chosen) || state.payrolls[0];
    state.chosen = chosen.key;
    const months = monthsOf(), at = months.indexOf(chosen.month);
    const from = state.shown && state.shown.month === chosen.month ? state.shown.period : chosen.period; // (the tab that was on, to slide from)
    state.shown = { month: chosen.month, period: chosen.period };
    const set = tickedSet();
    // each employee: their picture (or initials), name, signature state as one coloured line, take-home
    const people = entries().map((entry, i) => {
      const lines = window.PayslipPreview.lines(entry.slip, entry.dates), id = String(entry.emp.id), name = nameOf(entry.emp);
      const photo = typeof entry.emp.profile_image === 'string' ? entry.emp.profile_image.trim() : '';
      const face = `<span class="payroll-employee-avatar${photo ? ' has-photo' : ''}" aria-hidden="true"><span>${esc(initialsOf(name))}</span>${photo ? `<img src="${esc(photo)}" alt="" loading="lazy" decoding="async">` : ''}</span>`;
      return `<li style="--i:${Math.min(i, 14)}"><label class="ppr-person"><input type="checkbox" data-ppr-emp="${esc(id)}"${set.has(id) ? ' checked' : ''}><i aria-hidden="true"></i>${face}<span class="ppr-person-main"><b>${esc(name)}</b><small data-state="${lines.sign.state}">${signWord(lines)}</small></span><span class="ppr-person-pay">${peso(lines.take)}</span></label></li>`;
    }).join('');
    const tab = (period) => {
      const payroll = payrollAt(chosen.month, period), on = payroll === chosen;
      return `<button type="button" role="tab" class="ppr-half" data-ppr-half="${period}" aria-selected="${on}" tabindex="${on ? 0 : -1}"${payroll ? '' : ' disabled'}><i aria-hidden="true">${tileOf(period, chosen.month)}</i><span><b>${payrollName(period, chosen.month)}</b><small>${payroll ? many(payroll.count, 'payslip', 'payslips') : 'No payslips'}</small></span></button>`;
    };
    body.innerHTML = '<div class="ppr-layout"><aside class="ppr-side">'
      + '<section class="ppr-step" aria-labelledby="pprStep1"><h3 class="ppr-step-head" id="pprStep1"><span aria-hidden="true">1</span>Choose the payroll</h3>'
      + `<div class="ppr-month"><button type="button" data-ppr-month="1" aria-label="Earlier month"${at < months.length - 1 ? '' : ' disabled'}>${ICONS.left}</button><strong aria-live="polite">${esc(monthWord(chosen.month))}</strong><button type="button" data-ppr-month="-1" aria-label="Later month"${at > 0 ? '' : ' disabled'}>${ICONS.right}</button></div>`
      + `<div class="ppr-halves" role="tablist" aria-label="Which payroll" data-at="${from}"><span class="ppr-halves-glider" aria-hidden="true"></span>${tab(1)}${tab(2)}</div></section>`
      + '<section class="ppr-step is-people" aria-labelledby="pprStep2"><h3 class="ppr-step-head" id="pprStep2"><span aria-hidden="true">2</span>Choose who to print</h3>'
      + '<div class="ppr-people-head"><label class="ppr-person is-all"><input type="checkbox" data-ppr-all><i aria-hidden="true"></i><span class="ppr-person-main"><b>Everyone</b></span></label><b data-ppr-count></b></div>'
      + `<ul class="ppr-people" aria-label="Whose payslips to print">${people}</ul></section>`
      + (state.missed ? `<p class="ppr-warn">The payslips of ${many(state.missed, 'employee', 'employees')} could not be loaded. Close this window and open it again.</p>` : '')
      + '</aside><section class="ppr-stage" data-ppr-stage aria-label="The sheets as they will print"></section></div>'
      + `<footer class="ppr-foot"><div class="ppr-summary" data-ppr-summary></div><span class="ppr-tip"><small>Printer settings</small><b>A4 paper · Scale 100%</b></span><button type="button" class="ppr-print" data-ppr-print>${ICONS.printer}<span data-ppr-print-label>Print</span></button></footer>`;
    // a change of tab: the highlight slides from the tab that was on
    if (from !== chosen.period) requestAnimationFrame(() => requestAnimationFrame(() => { const tabs = body.querySelector('.ppr-halves'); if (tabs) tabs.dataset.at = String(chosen.period); }));
    drawSheets();
    // the focus stays on what was pressed (a month arrow that can go no further hands it to the other one)
    if (focus) { let el = body.querySelector(focus); if (el && el.disabled) el = body.querySelector('[data-ppr-month]:not(:disabled)') || body.querySelector('.ppr-half[aria-selected="true"]'); if (el) el.focus({ preventScroll: true }); }
  }

  async function load() {
    const turn = (state.turn += 1);
    body.innerHTML = '<p class="ppr-state">Loading payslips…</p>';
    paper.innerHTML = '';
    try {
      const employees = (await getJson('/api/employees?view=payslip')).filter((emp) => emp && emp.role !== 'admin').sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
      const results = await Promise.allSettled(employees.map((emp) => Promise.all([getJson('/api/payslips?employee_id=' + encodeURIComponent(emp.id)), getJson('/api/payroll-dates?employee_id=' + encodeURIComponent(emp.id)).catch(() => null)])));
      if (turn !== state.turn) return;
      state.missed = results.filter((result) => result.status !== 'fulfilled' || !Array.isArray(result.value[0])).length;
      state.people = employees.map((emp, i) => {
        const [slips, dates] = results[i].status === 'fulfilled' ? results[i].value : [[], null];
        return { emp, dates: Array.isArray(dates) ? dates : null, slips: new Map((Array.isArray(slips) ? slips : []).filter((slip) => slip && /^\d{4}-\d{2}$/.test(String(slip.month))).map((slip) => [keyOf(slip), slip])) };
      });
      const counts = new Map();
      state.people.forEach((person) => person.slips.forEach((slip, key) => counts.set(key, (counts.get(key) || 0) + 1)));
      state.payrolls = [...counts].map(([key, count]) => ({ key, month: key.split('|')[0], period: Number(key.split('|')[1]), count })).sort((a, b) => (a.key < b.key ? 1 : -1));
      state.ticked = new Map(); state.shown = null;
      if (!state.payrolls.some((payroll) => payroll.key === state.chosen)) state.chosen = state.payrolls.length ? state.payrolls[0].key : '';
      draw();
    } catch {
      if (turn === state.turn) body.innerHTML = '<p class="ppr-state is-error"><b>The payslips could not be loaded.</b> Check the connection, close this window and open it again.</p>';
    }
  }

  // Print: only the sheets go to the printer, each on its own A4 page with no margins of its own (the payslips keep
  // their own); the page is put back as it was when the print window closes
  const PAGE_RULE = '@page { size: A4 portrait; margin: 0; }';
  function afterPrint() {
    document.documentElement.classList.remove('ppr-printing');
    const rule = document.getElementById('payslipPrintPage'); if (rule) rule.remove();
  }
  async function print() {
    if (!paper.children.length) return;
    const button = dialog.querySelector('[data-ppr-print]');
    if (button) button.disabled = true;
    // the signatures are pictures: wait for them (not for long) so none prints empty
    await Promise.race([Promise.all([...paper.querySelectorAll('img')].map((img) => (img.complete ? null : new Promise((done) => { img.addEventListener('load', done, { once: true }); img.addEventListener('error', done, { once: true }); })))), new Promise((done) => setTimeout(done, 4000))]);
    afterPrint();
    const rule = document.createElement('style'); rule.id = 'payslipPrintPage'; rule.textContent = PAGE_RULE; document.head.append(rule);
    document.documentElement.classList.add('ppr-printing');
    if (button) button.disabled = !paper.children.length;
    window.print();
  }
  window.addEventListener('afterprint', afterPrint);

  body.addEventListener('change', (event) => {
    const target = event.target;
    const set = tickedSet();
    if (target.matches('[data-ppr-all]')) { set.clear(); if (target.checked) entries().forEach((entry) => set.add(String(entry.emp.id))); dialog.querySelectorAll('[data-ppr-emp]').forEach((box) => { box.checked = target.checked; }); drawSheets(); return; }
    if (target.matches('[data-ppr-emp]')) { if (target.checked) set.add(target.dataset.pprEmp); else set.delete(target.dataset.pprEmp); drawSheets(); }
  });
  // the payroll: another tab (15th / 30th), or the month arrows (the months with payslips; the same payroll of that
  // month when it has one, else the other)
  const pick = (payroll, focus) => { if (!payroll || payroll.key === state.chosen) return; state.chosen = payroll.key; draw(focus); };
  body.addEventListener('click', (event) => {
    if (event.target.closest('[data-ppr-print]')) { print(); return; }
    const current = state.payrolls.find((payroll) => payroll.key === state.chosen);
    const half = event.target.closest('[data-ppr-half]');
    if (half && current) { pick(payrollAt(current.month, Number(half.dataset.pprHalf)), `[data-ppr-half="${half.dataset.pprHalf}"]`); return; }
    const step = event.target.closest('[data-ppr-month]');
    if (step && current) {
      const months = monthsOf(), month = months[months.indexOf(current.month) + Number(step.dataset.pprMonth)];
      if (month) pick(payrollAt(month, current.period) || state.payrolls.find((payroll) => payroll.month === month), `[data-ppr-month="${step.dataset.pprMonth}"]`);
      return;
    }
    // Whole sheet | Zoom in, or a click on a sheet: the other view, with that sheet in sight
    const page = event.target.closest('[data-ppr-page]'), toggle = event.target.closest('[data-ppr-view]');
    if (!page && !toggle) return;
    const wide = toggle ? toggle.dataset.pprView === 'zoom' : !state.wide;
    if (wide === state.wide) return;
    const index = page ? [...page.parentNode.querySelectorAll('[data-ppr-page]')].indexOf(page) : 0;
    state.wide = wide;
    drawSheets();
    const stage = dialog.querySelector('[data-ppr-stage]'), now = stage ? stage.querySelectorAll('[data-ppr-page]')[index] : null;
    if (stage) stage.scrollTop = now && index > 0 ? now.offsetTop - 64 : 0;
    const button = toggle && dialog.querySelector(`[data-ppr-view="${toggle.dataset.pprView}"]`); if (button) button.focus({ preventScroll: true });
  });
  // the tabs with the arrow keys, as on the Payroll page
  body.addEventListener('keydown', (event) => {
    if ((event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') || !event.target.matches('[data-ppr-half]')) return;
    event.preventDefault();
    const other = body.querySelector('[data-ppr-half][aria-selected="false"]:not(:disabled)'); if (other) other.click();
  });
  opener.addEventListener('click', () => { load(); });
  dialog.addEventListener('close', () => { state.turn += 1; state.wide = false; state.shown = null; afterPrint(); paper.innerHTML = ''; body.innerHTML = '<p class="ppr-state">Loading payslips…</p>'; });
  // the preview follows the window's size
  if (window.ResizeObserver) new ResizeObserver(() => { const stage = dialog.querySelector('[data-ppr-stage]'); if (stage && stage.clientWidth) stage.style.setProperty('--ppr-zoom', String(zoomOf(stage))); }).observe(dialog);
})();
