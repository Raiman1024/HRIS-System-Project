// Announcement attachments as files (2026-10-26), as the system already keeps photos and documents: the file
// attached to an announcement lives in data/announcement-files/, and the database keeps its name, type and file name.
// Until then it was stored inside the database, and XAMPP's MySQL refuses any piece over 1 MB (max_allowed_packet):
// an attachment over about 0.5 MB failed with "Something went wrong" although the composer allows 5 MB.
// Files are only ever named here (<announcement>-<time>.<ending>), never after what the browser sent.
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, 'data', 'announcement-files');
// The files an announcement can carry (owner, 2026-10-29: "all type of attachment should be compatible" - every usual
// office file, but no programs or web pages, which could run on an employee's computer or inside the HRIS). Decided
// by the file's ending, not the type the browser sends (Windows browsers name .csv and .zip differently, some send
// none): ending -> the type kept and served, and how a page shows it: a picture in the post, a PDF opened in the
// browser, anything else downloaded. The pages check the same list (public/app.js, public/pay-setup.js).
const TYPES = {
  jpg: ['image/jpeg', 'picture'], jpeg: ['image/jpeg', 'picture'], png: ['image/png', 'picture'], webp: ['image/webp', 'picture'], gif: ['image/gif', 'picture'],
  pdf: ['application/pdf', 'open'],
  doc: ['application/msword', 'download'], docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'download'],
  xls: ['application/vnd.ms-excel', 'download'], xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'download'], csv: ['text/csv', 'download'],
  ppt: ['application/vnd.ms-powerpoint', 'download'], pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'download'],
  txt: ['text/plain', 'download'], zip: ['application/zip', 'download'],
};
const MAX_BYTES = 5 * 1024 * 1024;
const WORDS = 'Attach a picture (JPG, PNG, WebP, GIF), PDF, Word, Excel, PowerPoint, text or ZIP file under 5 MB.';
const endingOf = (mime) => Object.keys(TYPES).find((ending) => TYPES[ending][0] === mime);
const NAME = new RegExp(`^\\d+-\\d+\\.(${Object.keys(TYPES).join('|')}|bin)$`);

// An attachment as a page sends it ({ name, data: base64 }), checked: { name, mime, bytes } or { error }
function check(attachment) {
  const name = attachment && typeof attachment.name === 'string' ? attachment.name.trim() : '';
  const ending = (name.toLowerCase().match(/\.([a-z0-9]+)$/) || [])[1];
  if (!name || name.length > 255 || !TYPES[ending] || typeof attachment.data !== 'string') return { error: WORDS };
  const bytes = Buffer.from(attachment.data, 'base64');
  if (!bytes.length) return { error: 'This file is empty. Choose another one.' };
  if (bytes.length > MAX_BYTES) return { error: 'Attachment must be under 5 MB.' };
  return { name, mime: TYPES[ending][0], bytes };
}
// whether a browser shows this file itself (a picture or PDF); any other is sent as a download
const opensInBrowser = (mime) => /^image\/(jpeg|png|webp|gif)$/.test(mime) || mime === 'application/pdf';

// where a file name from the database is on disk (null for anything this file did not name)
const where = (fileName) => (typeof fileName === 'string' && NAME.test(fileName) ? path.join(DIR, fileName) : null);
const exists = (fileName) => { const at = where(fileName); try { return !!at && fs.statSync(at).size > 0; } catch { return false; } };

// Written beside its place, then moved in: a half-written file is never served
function save(announcementId, mime, bytes) {
  fs.mkdirSync(DIR, { recursive: true });
  const fileName = `${announcementId}-${Date.now()}.${endingOf(mime) || 'bin'}`;
  const target = path.join(DIR, fileName);
  fs.writeFileSync(target + '.tmp', bytes);
  fs.renameSync(target + '.tmp', target);
  return fileName;
}
function remove(fileName) {
  const at = where(fileName);
  if (at) fs.rm(at, { force: true }, () => {});
}

// The ones stored inside the database before 2026-10-26 move out once, at start (one at a time: each is read alone).
// A row is only changed once its file is confirmed on disk.
async function moveFromDatabase(pool) {
  const [rows] = await pool.query('SELECT announcement_id, mime FROM announcement_attachments WHERE file_name IS NULL AND data IS NOT NULL');
  let moved = 0;
  for (const row of rows) {
    const [[stored]] = await pool.query('SELECT data FROM announcement_attachments WHERE announcement_id = ?', [row.announcement_id]);
    if (!stored || !stored.data || !stored.data.length) continue;
    const fileName = save(row.announcement_id, row.mime, stored.data);
    if (!exists(fileName)) continue;
    await pool.query('UPDATE announcement_attachments SET file_name = ?, data = NULL WHERE announcement_id = ? AND file_name IS NULL', [fileName, row.announcement_id]);
    moved += 1;
  }
  if (moved) await pool.query('OPTIMIZE TABLE announcement_attachments'); // (the freed space goes back)
  return moved;
}

module.exports = { save, remove, where, exists, moveFromDatabase, check, opensInBrowser, DIR };
