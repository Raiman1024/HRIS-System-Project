// Passwords are kept scrambled, never as typed (owner asked 2026-10-14: they were stored as plain text, readable by anyone
// holding the database or a copy of it). Node's own scrypt: a stored password reads "scrypt$<salt>$<key>", both in
// base64url, 116 characters, so it fits the users.password column as it is.
// A password saved before this change is still plain text until it is converted: by the person signing in (login turns
// it into the scrambled form at once) or by `npm run hash-passwords` for everyone at once.
const crypto = require('crypto');

const PREFIX = 'scrypt$';
const KEY_BYTES = 64;

// At most 8 password checks run at once; the rest wait their turn (2026-10-19). Scrambling a password is slow on
// purpose, so a crowd signing in would otherwise take every background worker and pages, files and photos would wait
// behind them; this way half of the 16 (server.js) are always free for those.
const MAX_AT_ONCE = 8;
let running = 0;
const queue = [];
const scrypt = (plain, salt, length) => new Promise((resolve, reject) => {
  const done = () => { running -= 1; if (queue.length) queue.shift()(); };
  const start = () => {
    running += 1;
    try {
      crypto.scrypt(plain, salt, length, (error, key) => { done(); if (error) reject(error); else resolve(key); });
    } catch (error) { done(); reject(error); } // (a damaged stored password: refused at once, the queue moves on)
  };
  if (running < MAX_AT_ONCE) start(); else queue.push(start);
});

const isHashed = (stored) => typeof stored === 'string' && stored.startsWith(PREFIX) && stored.split('$').length === 3;

async function hash(plain) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(String(plain), salt, KEY_BYTES);
  return PREFIX + salt.toString('base64url') + '$' + key.toString('base64url');
}

// Whether `plain` is the password kept in `stored` (scrambled, or still plain text from before the change)
function verify(plain, stored) {
  return new Promise((resolve) => {
    if (typeof stored !== 'string' || !stored || typeof plain !== 'string' || !plain) return resolve(false);
    if (!isHashed(stored)) {
      const a = Buffer.from(plain), b = Buffer.from(stored);
      return resolve(a.length === b.length && crypto.timingSafeEqual(a, b));
    }
    const [, salt, key] = stored.split('$'), expected = Buffer.from(key, 'base64url');
    if (!expected.length) return resolve(false); // (a damaged stored password with no key part matches nothing)
    scrypt(plain, Buffer.from(salt, 'base64url'), expected.length).then((derived) => resolve(derived.length === expected.length && crypto.timingSafeEqual(derived, expected)), () => resolve(false));
  });
}

module.exports = { hash, verify, isHashed };
