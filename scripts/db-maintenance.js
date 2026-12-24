// Keeps the database small and quick:
// - photos and documents live as files on disk; the database keeps only their paths
//   (base64 copies made every table read — and every backup — megabytes heavier)
// - the indexes the attendance and leave pages search by exist
// Safe to run on every start: rows that were already moved are skipped, and a stored copy is only
// cleared once its file is confirmed on disk.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const fileExists = (publicPath, folder) => {
  if (typeof publicPath !== 'string' || !publicPath.startsWith('/')) return false;
  const relative = publicPath.replace(/^\/+/, '');
  const onDisk = folder === 'employee-files'
    ? path.join(ROOT, 'data', relative) // /employee-files/... is served from data/employee-files
    : path.join(ROOT, relative);        // /attendance-images/... is served from attendance-images
  try { return fs.statSync(onDisk).size > 0; } catch { return false; }
};

async function moveStoredFilesToDisk(pool, { saveAttendanceImageFile, saveEmployeeFile, saveProfileImageFile }) {
  const moved = { attendancePhotos: 0, nbiDocuments: 0, profilePhotos: 0, keptInDatabase: 0 };

  // Attendance photos: most already have a saved file; the stored copy is a duplicate
  const [photos] = await pool.query(
    "SELECT a.id, a.employee_id, a.attendance_type, a.timestamp, a.image_path, a.image_data, u.full_name FROM attendance a LEFT JOIN users u ON u.id = a.employee_id WHERE a.image_data IS NOT NULL AND a.image_data <> ''"
  );
  for (const row of photos) {
    let filePath = fileExists(row.image_path, 'attendance-images') ? row.image_path : null;
    if (!filePath) filePath = await saveAttendanceImageFile(row.image_data, row.employee_id, row.full_name, row.attendance_type, row.timestamp);
    if (filePath && fileExists(filePath, 'attendance-images')) {
      await pool.query('UPDATE attendance SET image_path = ?, image_data = NULL WHERE id = ?', [filePath, row.id]);
      moved.attendancePhotos += 1;
    } else moved.keptInDatabase += 1;
  }

  // NBI clearance: registration already saves the file (path in nbi_clearance_name); the stored copy is a duplicate
  const [documents] = await pool.query(
    "SELECT id, username, nbi_clearance, nbi_clearance_name, nbi_clearance_data FROM users WHERE nbi_clearance_data IS NOT NULL AND nbi_clearance_data <> ''"
  );
  for (const row of documents) {
    let filePath = fileExists(row.nbi_clearance_name, 'employee-files') ? row.nbi_clearance_name : null;
    if (!filePath) filePath = saveEmployeeFile(row.nbi_clearance_data, row.nbi_clearance || 'nbi-clearance.pdf', row.username, 'nbi');
    if (filePath && fileExists(filePath, 'employee-files')) {
      await pool.query("UPDATE users SET nbi_clearance_name = ?, nbi_clearance_data = '' WHERE id = ?", [filePath, row.id]);
      moved.nbiDocuments += 1;
    } else moved.keptInDatabase += 1;
  }

  // Profile photos: saved as image files, the database keeps the link
  const [profiles] = await pool.query("SELECT id, username, profile_image FROM users WHERE profile_image LIKE 'data:%'");
  for (const row of profiles) {
    const filePath = saveProfileImageFile(row.profile_image, row.id, row.username);
    if (filePath && fileExists(filePath, 'employee-files')) {
      await pool.query('UPDATE users SET profile_image = ? WHERE id = ?', [filePath, row.id]);
      moved.profilePhotos += 1;
    } else moved.keptInDatabase += 1;
  }

  // Give the freed space back so table reads stay small
  if (moved.attendancePhotos) await pool.query('OPTIMIZE TABLE attendance');
  if (moved.nbiDocuments || moved.profilePhotos) await pool.query('OPTIMIZE TABLE users');
  return moved;
}

// Indexes for what the pages look up: one employee's attendance by time, one employee's leave requests.
// Checked through information_schema (the database file answers it as MySQL did).
const INDEXES = [
  { table: 'attendance', name: 'idx_attendance_employee_time', columns: '(employee_id, timestamp)' },
  { table: 'leave_requests', name: 'idx_leave_requests_employee', columns: '(employee_id)' },
  // (everyone's records between two times - the bell's last two days, the overtime list, the pages' recent weeks - read
  // every row of the table without it; 2026-10-21)
  { table: 'attendance', name: 'idx_attendance_time', columns: '(timestamp)' }
];
async function ensureIndexes(pool) {
  const created = [];
  for (const index of INDEXES) {
    const [existing] = await pool.query(
      'SELECT 1 FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ? LIMIT 1',
      [index.table, index.name]
    );
    if (existing.length) continue;
    await pool.query(`CREATE INDEX ${index.name} ON ${index.table} ${index.columns}`);
    created.push(index.name);
  }
  return created;
}

module.exports = { moveStoredFilesToDisk, ensureIndexes };
