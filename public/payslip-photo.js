// The picture of a payslip, the page's side (owner asked 2026-10-12: "add a payroll folder as well so it can be generated
// the photo of the payroll and saved it on the test folder"). The server opens payslip-photo.html in a hidden browser
// and calls window.payslipPhoto.show(...) for each payslip it wants a picture of (payroll-photos.js); this draws that
// payslip the way HR's "View" does (payslips.js: openPayslipView) and answers where it is on the page.
(() => {
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function show(employeeId, month, period, name) {
    document.querySelectorAll('dialog').forEach((old) => old.remove());
    if (typeof window.openPayslipView !== 'function') return { ok: false, why: 'the payslip view did not load' };
    const response = await fetch('/api/payslips?employee_id=' + encodeURIComponent(employeeId), { cache: 'no-store' });
    if (!response.ok) return { ok: false, why: 'payslips answered ' + response.status };
    const slips = await response.json();
    const slip = (Array.isArray(slips) ? slips : []).find((item) => item.month === month && Number(item.period) === Number(period));
    if (!slip) return { ok: false, why: 'no such payslip' };
    await window.openPayslipView(slip, { id: employeeId, full_name: name || 'Employee' }, null);
    const doc = document.querySelector('dialog.ep-slip-dialog .ep-doc');
    if (!doc) return { ok: false, why: 'the payslip was not drawn' };
    // on a picture nothing can be pressed: the absent and late dates are shown open
    doc.querySelectorAll('details').forEach((more) => { more.open = true; });
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    // the signature, the profile picture and the letters are all there before the picture is taken
    await Promise.all([...doc.querySelectorAll('img')].map((img) => (img.complete ? null : Promise.race([new Promise((resolve) => { img.addEventListener('load', resolve, { once: true }); img.addEventListener('error', resolve, { once: true }); }), wait(5000)]))));
    if (document.fonts && document.fonts.ready) await Promise.race([document.fonts.ready, wait(4000)]);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const box = doc.getBoundingClientRect();
    const open = !!(slip.attendance_detail && typeof slip.attendance_detail === 'object' && slip.attendance_detail.open === true);
    return { ok: true, x: Math.max(0, box.left + window.scrollX), y: Math.max(0, box.top + window.scrollY), width: Math.ceil(box.width), height: Math.ceil(box.height), open, signature: slip.signature_state || '' };
  }
  window.payslipPhoto = { show };
})();
