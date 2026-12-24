// Profile pictures are kept in two places (owner's choice, 2026-10-08): the file in data/employee-files/profile, which
// is what pages load, and a copy inside the database. Each one can rebuild the other:
//   - the file is missing (a folder was replaced or not copied)  -> it is written back from the database copy
//   - the database lost the link but the file is still in the folder -> the account is linked to it again
// The copy is stored in parts of 256 KB: XAMPP's MySQL refuses anything over 1 MB in one piece, and a picture sent
// as part of a query takes twice its size.
const fs = require('fs');
const path = require('path');

const PUBLIC_PREFIX = '/employee-files/profile/';
const PART_BYTES = 256 * 1024;
const SAFE_NAME = /^[a-z0-9][a-z0-9._-]{0,200}\.(png|jpe?g|webp|gif)$/i;
const TABLE = `CREATE TABLE IF NOT EXISTS profile_image_backups (
  user_id INT NOT NULL,
  part INT NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  size INT NOT NULL,
  data MEDIUMBLOB NOT NULL,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, part)
)`;

module.exports = function profileImageBackup({ dir, sanitizeFileName }) {
  let ready = null;
  const ensureTable = (pool) => (ready || (ready = pool.query(TABLE).catch((error) => { ready = null; throw error; })));
  const fileOf = (name) => path.join(dir, name);

  // The picture file `name` of this account, copied into the database (replacing the copy it had).
  async function save(pool, userId, name) {
    if (!SAFE_NAME.test(name)) return false;
    const bytes = await fs.promises.readFile(fileOf(name));
    if (!bytes.length) return false;
    await ensureTable(pool);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query('DELETE FROM profile_image_backups WHERE user_id = ?', [userId]);
      for (let part = 0, at = 0; at < bytes.length; part += 1, at += PART_BYTES) {
        await connection.query('INSERT INTO profile_image_backups (user_id, part, file_name, size, data) VALUES (?, ?, ?, ?, ?)', [userId, part, name, bytes.length, bytes.subarray(at, at + PART_BYTES)]);
      }
      await connection.commit();
      return true;
    } catch (error) {
      await connection.rollback().catch(() => {});
      throw error;
    } finally {
      connection.release();
    }
  }

  // The database copy of this account's picture, or null when there is none (or it is incomplete).
  async function read(pool, userId) {
    await ensureTable(pool);
    const [parts] = await pool.query('SELECT part, file_name, size, data FROM profile_image_backups WHERE user_id = ? ORDER BY part', [userId]);
    if (!parts.length) return null;
    const bytes = Buffer.concat(parts.map((row) => row.data));
    if (bytes.length !== Number(parts[0].size) || parts.some((row, index) => row.part !== index)) return null;
    return { name: parts[0].file_name, bytes };
  }

  // The picture file `name` written back from the database copy. False when there is no copy to write.
  async function restore(pool, userId, name) {
    if (!SAFE_NAME.test(name)) return false;
    const copy = await read(pool, userId);
    if (!copy) return false;
    await fs.promises.mkdir(dir, { recursive: true });
    // (written beside it first, so a page never loads half a picture)
    const partial = fileOf(`${name}.${process.pid}.restoring`);
    await fs.promises.writeFile(partial, copy.bytes);
    await fs.promises.rename(partial, fileOf(name));
    return true;
  }

  async function forget(pool, userId) {
    await ensureTable(pool);
    await pool.query('DELETE FROM profile_image_backups WHERE user_id = ?', [userId]);
  }

  // The newest picture file in the folder that belongs to this account. Files are named
  // <username>-<id>-<time>.<type>; both the username and the id must match, so one account is never given another's.
  function newestFileOf(user, files) {
    const prefix = `${sanitizeFileName(user.username || 'employee')}-${user.id}-`;
    let best = null;
    for (const name of files) {
      if (!name.startsWith(prefix) || !SAFE_NAME.test(name)) continue;
      const time = Number(name.slice(prefix.length).split('.')[0]);
      if (/^\d+\.[a-z]+$/i.test(name.slice(prefix.length)) && (!best || time > best.time)) best = { name, time };
    }
    return best ? best.name : null;
  }

  // Run once when the server starts: every picture gets its database copy, missing files are written back, and an
  // account whose link was lost is linked again to the picture that is still in the folder (or in the database copy).
  async function sync(pool) {
    await ensureTable(pool);
    const done = { copied: 0, restored: 0, relinked: 0, lost: [] };
    const [users] = await pool.query('SELECT id, username, full_name, profile_image FROM users');
    const [copies] = await pool.query('SELECT user_id, file_name FROM profile_image_backups WHERE part = 0');
    const copyOf = new Map(copies.map((row) => [Number(row.user_id), row.file_name]));
    const files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
    const relink = async (user, name) => {
      await pool.query('UPDATE users SET profile_image = ? WHERE id = ?', [PUBLIC_PREFIX + name, user.id]);
      done.relinked += 1;
    };
    for (const user of users) {
      const link = typeof user.profile_image === 'string' ? user.profile_image.trim() : '';
      if (link && !link.startsWith(PUBLIC_PREFIX)) continue; // (a picture still stored as text is moved to a file by db-maintenance first)
      let name = link ? path.basename(link) : '';
      if (name && !SAFE_NAME.test(name)) continue;
      try {
        if (name && fs.existsSync(fileOf(name))) {
          if (copyOf.get(user.id) !== name) { await save(pool, user.id, name); done.copied += 1; }
          continue;
        }
        // No usable file behind the link (or no link at all): the database copy first, then the folder.
        if (copyOf.has(user.id)) {
          const target = name || copyOf.get(user.id);
          if (await restore(pool, user.id, target)) {
            done.restored += 1;
            if (!name) await relink(user, target);
            continue;
          }
        }
        const inFolder = newestFileOf(user, files);
        if (inFolder) {
          await relink(user, inFolder);
          await save(pool, user.id, inFolder);
          done.copied += 1;
        } else if (name) done.lost.push(user.full_name || user.username || `#${user.id}`);
      } catch (error) {
        console.warn('[profile pictures] account', user.id, 'skipped:', error.message);
      }
    }
    return done;
  }

  // In front of the picture folder: a picture whose file is missing is written back from the database copy just
  // before it is served, so the page that asked for it still gets it. A name with nothing to restore is not looked
  // up again for a minute.
  function restoreOnMiss(getPool) {
    const working = new Map();
    const nothing = new Map();
    return async (req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      let name = '';
      try { name = decodeURIComponent(req.path.replace(/^\/+/, '')); } catch { return next(); }
      if (!SAFE_NAME.test(name) || fs.existsSync(fileOf(name))) return next();
      const pool = getPool();
      if (!pool || (nothing.get(name) || 0) > Date.now()) return next();
      try {
        if (!working.has(name)) {
          working.set(name, (async () => {
            const [[user]] = await pool.query('SELECT id FROM users WHERE profile_image = ? LIMIT 1', [PUBLIC_PREFIX + name]);
            const restored = user ? await restore(pool, user.id, name) : false;
            if (restored) console.log('[profile pictures] restored from the database copy:', name);
            return restored;
          })().finally(() => working.delete(name)));
        }
        if (!(await working.get(name))) {
          if (nothing.size > 500) nothing.clear();
          nothing.set(name, Date.now() + 60000);
        }
      } catch (error) {
        console.warn('[profile pictures] restore failed for', name + ':', error.message);
      }
      next();
    };
  }

  return { save, read, restore, forget, sync, restoreOnMiss, ensureTable };
};
