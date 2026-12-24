// Files attached to a request, the pages' side (owner asked 2026-10-12: "add a file attachments on the requests on the
// leave requests"). The server (request-attachments.js) keeps them and decides who may open one; this file
//   - knows which files each request has (window.RequestFiles.list / html / chip), for the employee's Leave history
//     and for HR's Leave & Filings;
//   - checks a chosen file before it is sent, and sends the chosen files after the request itself is filed (upload).
// kind: 'leave' (ref = the leave request's number).
(() => {
  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const store = { items: null, loading: null, seen: '', maxFiles: 5, maxBytes: 5 * 1024 * 1024 };
  const ICON = {
    clip: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m20.5 11.5-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="m4 18 5.5-5 4 3.5 2.5-2 4 3.5"/></svg>',
    doc: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/></svg>'
  };
  const sizeOf = (bytes) => (bytes >= 1048576 ? (bytes / 1048576).toFixed(1).replace(/\.0$/, '') + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB');
  // what a file is, by its name's ending (a browser does not always say)
  const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', txt: 'text/plain' };
  const typeOf = (file) => TYPES[(String(file.name || '').split('.').pop() || '').toLowerCase()] || (Object.values(TYPES).includes(file.type) ? file.type : '');
  const isPhoto = (file) => /^image\//.test(typeOf(file));
  // A photo straight from a phone's camera is often larger than the limit. It is made smaller here before it is sent
  // (long side 2200 px, still easy to read), so the employee is not told to go and shrink it. Up to PHOTO_MAX is taken.
  const PHOTO_MAX = 30 * 1024 * 1024, SHRINK_FROM = 1.5 * 1024 * 1024, EDGE = 2200;

  // what the server has now; pages that draw from it hear "request-files-loaded" when something changed
  function load() {
    if (store.loading) return store.loading;
    const first = store.items === null;
    store.loading = fetch('/api/request-attachments', { cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('unavailable'))))
      .then((body) => { store.items = Array.isArray(body.items) ? body.items : []; if (body.max_files) store.maxFiles = Number(body.max_files); if (body.max_bytes) store.maxBytes = Number(body.max_bytes); })
      .catch(() => { if (!store.items) store.items = []; })
      .finally(() => {
        store.loading = null;
        const now = store.items.map((item) => item.id).join(',');
        if (!first && now === store.seen) return;
        store.seen = now;
        document.dispatchEvent(new Event('request-files-loaded'));
      });
    return store.loading;
  }
  // the files of one request, in the order they were attached
  const list = (kind, ref, employeeId) => (store.items || []).filter((item) => item.kind === kind && String(item.ref) === String(ref) && (employeeId == null || String(item.employee_id) === String(employeeId))).sort((a, b) => a.id - b.id);
  // the files as links (a picture and a PDF open in a new tab; a Word or text file is downloaded); '' when there are none
  function html(kind, ref, employeeId) {
    const files = list(kind, ref, employeeId);
    if (!files.length) return '';
    return `<ul class="rqf-list">${files.map((file) => `<li><a class="rqf-file" href="${esc(file.url)}" target="_blank" rel="noopener" data-type="${/^image\//.test(file.mime) ? 'image' : 'doc'}"><i aria-hidden="true">${/^image\//.test(file.mime) ? ICON.image : ICON.doc}</i><b>${esc(file.name)}</b><small>${esc(sizeOf(file.size))}</small></a></li>`).join('')}</ul>`;
  }
  // a short word for a card: "2 files"; '' when there are none
  function chip(kind, ref, employeeId) {
    const count = list(kind, ref, employeeId).length;
    return count ? `<span class="rqf-chip">${ICON.clip}${count} ${count === 1 ? 'file' : 'files'}</span>` : '';
  }
  // a chosen file, before it is sent: '' when it can go, else what is wrong with it
  function problem(file) {
    if (!file || !file.size) return 'That file is empty.';
    if (!typeOf(file)) return `“${file.name}” can’t be attached. Choose a photo (JPG, PNG), a PDF, a Word document or a text file.`;
    if (file.size > (isPhoto(file) ? PHOTO_MAX : store.maxBytes)) return `“${file.name}” is too large (${sizeOf(file.size)}). A file can be ${sizeOf(store.maxBytes)} at most.`;
    return '';
  }
  const read = (file) => new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result || '')); reader.onerror = () => reject(new Error('could not be read')); reader.readAsDataURL(file); });
  // the file as it is sent: { name, data }. A large photo is redrawn smaller, as a JPG; anything else goes as it is.
  async function sendable(file) {
    const type = typeOf(file);
    if (isPhoto(file) && file.size > SHRINK_FROM && window.createImageBitmap) {
      try {
        const picture = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
        const scale = Math.min(1, EDGE / Math.max(picture.width, picture.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(picture.width * scale));
        canvas.height = Math.max(1, Math.round(picture.height * scale));
        const pen = canvas.getContext('2d');
        pen.fillStyle = '#fff';
        pen.fillRect(0, 0, canvas.width, canvas.height);
        pen.drawImage(picture, 0, 0, canvas.width, canvas.height);
        if (picture.close) picture.close();
        const small = canvas.toDataURL('image/jpeg', .86);
        if (/^data:image\/jpeg;base64,/.test(small) && small.length * .75 < file.size) return { name: String(file.name || 'photo').replace(/\.(jpe?g|png|webp)$/i, '') + '.jpg', data: small };
      } catch { /* sent as it is */ }
    }
    const raw = await read(file);
    return { name: file.name, data: 'data:' + type + ';base64,' + raw.slice(raw.indexOf(',') + 1) };
  }
  // sends the files of a request that was just filed, one after another: { sent, failed: [what went wrong] }
  async function upload(kind, ref, files, onStep) {
    const out = { sent: 0, failed: [] };
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (onStep) onStep(i + 1, files.length);
      try {
        const ready = await sendable(file);
        const response = await fetch('/api/request-attachments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, ref: String(ref), name: ready.name, data: ready.data }) });
        const body = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(body.message || (response.status === 413 ? 'It is too large' : 'It could not be sent'));
        out.sent++;
      } catch (error) { out.failed.push(`“${file.name}” (${String(error.message || 'It could not be sent').replace(/\.$/, '')})`); }
    }
    await load();
    return out;
  }
  window.RequestFiles = { load, list, html, chip, problem, upload, sizeOf, isPhoto, icon: ICON, limits: () => ({ maxFiles: store.maxFiles, maxBytes: store.maxBytes }) };
  // kept up to date while the page is open (HR sees a file an employee has just attached)
  setInterval(() => { if (!document.hidden) load(); }, 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  load();
})();
