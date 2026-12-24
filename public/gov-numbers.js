// Government numbers written the way they are read (owner asked 2026-10-16: the Add employee form refused
// "123123123123" with "Format: 000-000-000-000", and the dashes had to be typed by hand). A field with one of these
// numbers puts the dashes in as the number is typed or pasted, keeps only the digits, and stops at the number's length.
// Used by the Add employee form (employee-registration.js) and the Employees page's Edit information window
// (admin-employees.html), so a number is written the same way wherever it was typed. Saved with its dashes, as before.
(function () {
  // how many digits each part has: TIN 000-000-000-000, SSS 00-0000000-0, PhilHealth 00-000000000-0, Pag-IBIG 0000-0000-0000
  const FORMATS = { tin: [3, 3, 3, 3], sss: [2, 7, 1], philhealth: [2, 9, 1], pagibig: [4, 4, 4] };
  const lengthOf = (kind) => FORMATS[kind].reduce((sum, size) => sum + size, 0);
  const digitsOf = (value) => String(value || '').replace(/\D/g, '');

  // "123123123123" -> "123-123-123-123"; a part-typed number gets the dashes it has earned so far ("1231" -> "123-1")
  const format = (kind, value) => {
    if (!FORMATS[kind]) return String(value || '');
    const digits = digitsOf(value).slice(0, lengthOf(kind));
    const parts = [];
    let at = 0;
    for (const size of FORMATS[kind]) {
      if (at >= digits.length) break;
      parts.push(digits.slice(at, at + size));
      at += size;
    }
    return parts.join('-');
  };
  const complete = (kind, value) => !!FORMATS[kind] && digitsOf(value).length === lengthOf(kind);
  // the written form of the number ("000-000-000-000" for TIN), for a hint or a placeholder
  const pattern = (kind) => (FORMATS[kind] || []).map((size) => '0'.repeat(size)).join('-');
  // A saved value shown again: tidied when it is only digits (with or without dashes or spaces); anything else
  // ("N/A", a note) is shown as it was saved, so opening and saving a record never changes it on its own.
  const tidy = (kind, value) => (/^[\d\s-]*$/.test(String(value || '')) ? format(kind, value) : String(value || ''));

  // The field formats itself as it is typed; the caret stays after the digit just typed, even when a dash was put in
  // before it. `onInput(value)` is told each change, after the formatting.
  const attach = (input, kind, onInput) => {
    if (!input || !FORMATS[kind]) return;
    input.setAttribute('inputmode', 'numeric');
    if (!input.getAttribute('placeholder')) input.setAttribute('placeholder', pattern(kind));
    input.addEventListener('input', () => {
      const before = input.value;
      const caret = input.selectionStart == null ? before.length : input.selectionStart;
      const digitsBefore = digitsOf(before.slice(0, caret)).length;
      const after = format(kind, before);
      if (after !== before) {
        input.value = after;
        let at = 0, seen = 0;
        while (at < after.length && seen < digitsBefore) { if (/\d/.test(after[at])) seen += 1; at += 1; }
        try { input.setSelectionRange(at, at); } catch { /* a field type without a caret */ }
      }
      if (onInput) onInput(input.value);
    });
    input.value = tidy(kind, input.value);
  };

  window.GovNumbers = { FORMATS, format, complete, pattern, tidy, attach };
})();
