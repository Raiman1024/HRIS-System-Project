// One-time passwords for new accounts (owner, 2026-10-20: a new account's first sign-in must set its own password).
// The server makes one when an account is made, or when the admin asks for a new one: easy to read out and type, a short
// word and four digits ("mango-4827"). It is kept scrambled in the account's password field as
// "first:<expires>:<scrambled>", and signs in once, within 7 days, only to choose the account's own password.
const crypto = require('crypto');
const passwords = require('./passwords');

const PREFIX = 'first:', LIFE_MS = 7 * 86400000;
const WORDS = ['apple', 'mango', 'lemon', 'grape', 'melon', 'peach', 'berry', 'coral', 'pearl', 'river', 'ocean', 'cloud',
  'sunny', 'green', 'amber', 'olive', 'maple', 'cedar', 'tiger', 'eagle', 'panda', 'koala', 'zebra', 'otter', 'robin',
  'candy', 'honey', 'sugar', 'cocoa', 'bread', 'piano', 'flute', 'rocket', 'comet', 'planet', 'spark', 'light', 'smile',
  'happy', 'lucky', 'brave', 'swift', 'quiet', 'sunset', 'island', 'beach', 'garden', 'forest', 'meadow', 'bloom', 'tulip',
  'daisy', 'lotus', 'orchid', 'violet', 'silver', 'golden', 'breeze', 'pebble', 'bamboo', 'coconut', 'papaya', 'banana',
  'cherry', 'kiwi', 'orange', 'yellow', 'purple', 'window', 'pillow', 'basket', 'candle', 'ladder', 'mirror', 'button',
  'castle', 'harbor', 'valley', 'canyon', 'desert', 'glacier', 'thunder', 'rainbow', 'falcon', 'parrot', 'dolphin',
  'turtle', 'rabbit', 'kitten', 'puppy', 'lizard', 'beetle', 'cactus', 'clover', 'acorn', 'walnut', 'almond', 'pepper'];

const make = () => WORDS[crypto.randomInt(WORDS.length)] + '-' + String(crypto.randomInt(10000)).padStart(4, '0');
const store = async (code) => PREFIX + (Date.now() + LIFE_MS) + ':' + await passwords.hash(code);
// { expires, hash } for a password field holding a one-time password, else null
function read(stored) {
  if (typeof stored !== 'string' || !stored.startsWith(PREFIX)) return null;
  const rest = stored.slice(PREFIX.length), cut = rest.indexOf(':');
  const expires = Number(rest.slice(0, cut)), hash = rest.slice(cut + 1);
  return cut > 0 && Number.isFinite(expires) && passwords.isHashed(hash) ? { expires, hash } : null;
}

module.exports = { make, store, read, LIFE_MS };
