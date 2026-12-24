// The secure door (2026-10-09). The HR site is opened on the office network as plain http, and a browser only gives a page
// the camera itself on a secure (https) address. Phones therefore take the attendance photo with their own camera app —
// and some phones (reported: Honor 600 5G) close the page every time that app opens, so the photo never arrives.
//
// This opens the SAME site a second time on a secure address (https, port 3443 unless HTTPS_PORT says otherwise), so
// a phone can take the photo inside the page and never leave it. The http address keeps working exactly as before.
// HTTPS_PORT may list several doors (2026-10-29: HTTPS_PORT=443,3443); phones are sent to the first one that is open.
//
// The certificate is made here, by this computer, for this computer's own addresses (kept in data/https/), plus the
// office names in HTTPS_NAMES (e.g. HTTPS_NAMES=hris.example.com). No outside company has signed it, so a browser
// shows a warning the first time ("Your connection is not private"): the employee taps Advanced, then Proceed. It is
// made again when this computer's network address or the names change, or it nears its end.
const https = require('https');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');

// --- a certificate, written out by hand (DER) and signed with this computer's own key
const size = (n) => (n < 0x80 ? Buffer.from([n]) : n < 0x100 ? Buffer.from([0x81, n]) : n < 0x10000 ? Buffer.from([0x82, n >> 8, n & 0xff]) : Buffer.from([0x83, n >> 16, (n >> 8) & 0xff, n & 0xff]));
const der = (tag, body) => Buffer.concat([Buffer.from([tag]), size(body.length), body]);
const seq = (...parts) => der(0x30, Buffer.concat(parts));
const oid = (dotted) => {
  const parts = dotted.split('.').map(Number), bytes = [parts[0] * 40 + parts[1]];
  for (let value of parts.slice(2)) { const chunk = [value & 0x7f]; value = Math.floor(value / 128); while (value > 0) { chunk.unshift((value & 0x7f) | 0x80); value = Math.floor(value / 128); } bytes.push(...chunk); }
  return der(0x06, Buffer.from(bytes));
};
const integer = (bytes) => der(0x02, bytes[0] & 0x80 ? Buffer.concat([Buffer.from([0]), bytes]) : bytes);
const time = (date) => der(0x17, Buffer.from(date.toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z', 'ascii'));
const NULL = Buffer.from([0x05, 0x00]);
const SHA256_RSA = seq(oid('1.2.840.113549.1.1.11'), NULL);
const pem = (label, bytes) => `-----BEGIN ${label}-----\n${bytes.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;

// { key, cert } (PEM) for these addresses: valid from yesterday for five years
function selfSigned(ips, names = ['localhost']) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const name = seq(der(0x31, seq(oid('2.5.4.3'), der(0x0c, Buffer.from('HRIS (this computer)', 'utf8')))));
  const from = new Date(Date.now() - 86400000), until = new Date(Date.now() + 5 * 365 * 86400000);
  const alternative = seq(...names.map((n) => der(0x82, Buffer.from(n, 'ascii'))), ...ips.map((ip) => der(0x87, Buffer.from(ip.split('.').map(Number)))));
  const extensions = der(0xa3, seq(
    seq(oid('2.5.29.17'), der(0x04, alternative)),                                                 // the addresses it is for
    seq(oid('2.5.29.19'), der(0x01, Buffer.from([0xff])), der(0x04, seq())),                        // not an authority
    seq(oid('2.5.29.15'), der(0x01, Buffer.from([0xff])), der(0x04, der(0x03, Buffer.from([0x05, 0xa0])))), // signs and exchanges keys
    seq(oid('2.5.29.37'), der(0x04, seq(oid('1.3.6.1.5.5.7.3.1'))))                                  // a web server
  ));
  const serial = crypto.randomBytes(9); serial[0] &= 0x7f; serial[0] |= 0x01;
  const body = seq(der(0xa0, integer(Buffer.from([2]))), integer(serial), SHA256_RSA, name, seq(time(from), time(until)), name, publicKey.export({ type: 'spki', format: 'der' }), extensions);
  const signature = crypto.sign('sha256', body, privateKey);
  const cert = pem('CERTIFICATE', seq(body, SHA256_RSA, der(0x03, Buffer.concat([Buffer.from([0]), signature]))));
  if (!new crypto.X509Certificate(cert).verify(publicKey)) throw new Error('The certificate did not verify.');
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert, until };
}

const lanAddresses = () => Object.values(os.networkInterfaces()).flat().filter((entry) => entry && entry.family === 'IPv4' && !entry.internal).map((entry) => entry.address).sort();

// The office names from HTTPS_NAMES (comma separated); anything that is not a plain host name is left out
const officeNames = () => String(process.env.HTTPS_NAMES || '').split(',').map((name) => name.trim().toLowerCase()).filter((name) => /^[a-z0-9.-]+$/.test(name));

// The kept certificate, or a new one when there is none, an address or name is missing from it, or it ends soon
function certificate(dir) {
  const files = { key: path.join(dir, 'server-key.pem'), cert: path.join(dir, 'server-cert.pem'), about: path.join(dir, 'about.json') };
  const ips = ['127.0.0.1', ...lanAddresses()], names = [...new Set(['localhost', ...officeNames()])];
  try {
    const about = JSON.parse(fs.readFileSync(files.about, 'utf8')), keptNames = about.names || ['localhost'];
    if (ips.every((ip) => about.ips.includes(ip)) && names.every((name) => keptNames.includes(name)) && Date.parse(about.until) - Date.now() > 30 * 86400000) return { key: fs.readFileSync(files.key, 'utf8'), cert: fs.readFileSync(files.cert, 'utf8'), ips: about.ips, names: keptNames, made: false };
  } catch { /* none yet, or unreadable: make one */ }
  const made = selfSigned(ips, names);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(files.key, made.key, { mode: 0o600 });
  fs.writeFileSync(files.cert, made.cert);
  fs.writeFileSync(files.about, JSON.stringify({ ips, names, until: made.until.toISOString(), made: new Date().toISOString() }, null, 2));
  return { key: made.key, cert: made.cert, ips, names, made: true };
}

let doors = [];          // the secure ports asked for, first = the one phones are sent to
const open = new Set();  // those actually open

// Asked by a page that wants to move a phone to the secure address: the port, or null while every door is shut
function registerSecureDoor(app) {
  app.get('/api/secure-door', (req, res) => res.set('Cache-Control', 'no-store').json({ port: doors.find((door) => open.has(door)) || null, secure: !!req.secure }));
}

// Opens the doors for this Express app. HTTPS_PORT=off keeps them shut; a busy port is said once and the site goes on without it.
function openSecureDoor(app, { dir = path.join(__dirname, 'data', 'https'), port = process.env.HTTPS_PORT } = {}) {
  if (String(port || '').toLowerCase() === 'off') return null;
  doors = [...new Set(String(port || '').split(',').map(Number).filter((number) => number > 0))];
  if (!doors.length) doors.push(3443);
  let made;
  try { made = certificate(dir); } catch (error) { console.error('Secure address: the certificate could not be made —', error.message); return null; }
  return doors.map((number, index) => {
    const server = https.createServer({ key: made.key, cert: made.cert }, app);
    server.on('error', (error) => { open.delete(number); console.error(`Secure address: port ${number} could not be opened (${error.code || error.message}). The site still works on its usual address.`); });
    server.listen(number, '0.0.0.0', () => {
      open.add(number);
      console.log(`Secure address (camera inside the page on phones): https://YOUR-PC-IP:${number}` + (made.made && index === 0 ? ' — new certificate made for ' + [...made.names, ...made.ips].join(', ') : ''));
    });
    return server;
  });
}

module.exports = { registerSecureDoor, openSecureDoor, selfSigned, lanAddresses };
