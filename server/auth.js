// Access codes and sign-in cookies.
//
// A person signs in with a code the owner gave them. The server answers with a cookie that is
// signed (HMAC-SHA256) so it can't be forged or changed, is HttpOnly (page scripts can't read it)
// and SameSite=Lax. The cookie also carries a fingerprint of the person's code, so changing or
// removing a code ends that person's sessions the next time the server starts.
import crypto from 'node:crypto';
import { normalizeCode } from './config.js';

export const COOKIE_NAME = 'pb_session';

const sha256 = s => crypto.createHash('sha256').update(s).digest();

export function parseCookies(header = '') {
  const out = Object.create(null);
  for (const part of String(header).split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const key = part.slice(0, i).trim();
    if (!key || key in out) continue;
    const raw = part.slice(i + 1).trim();
    try { out[key] = decodeURIComponent(raw); } catch { out[key] = raw; }
  }
  return out;
}

export function createAuth(config, now = Date.now) {
  const hmac = (label, data) =>
    crypto.createHmac('sha256', config.sessionSecret).update(`${label}\0${data}`).digest();

  const people = config.people.map(p => ({
    name: p.name,
    hash: sha256(p.normalized),
    fingerprint: hmac('code-fingerprint', p.normalized).subarray(0, 9).toString('base64url'),
  }));
  const byName = new Map(people.map(p => [p.name.toLowerCase(), p]));

  // Checks every code, never stopping early, so timing doesn't reveal how close a guess was.
  function findPerson(code) {
    const guess = sha256(normalizeCode(code));
    let found = null;
    for (const p of people) {
      if (crypto.timingSafeEqual(guess, p.hash)) found = p;
    }
    return found;
  }

  const sign = payload => hmac('session', payload).toString('base64url');

  function cookie(value, maxAgeSeconds, secure) {
    return [
      `${COOKIE_NAME}=${value}`,
      `Max-Age=${maxAgeSeconds}`,
      'Path=/',
      'HttpOnly',
      'SameSite=Lax',
      secure ? 'Secure' : null,
    ].filter(Boolean).join('; ');
  }

  function issue(person, { secure = false } = {}) {
    const issuedAt = Math.floor(now() / 1000);
    const payload = Buffer.from(JSON.stringify({
      v: 1,
      n: person.name,
      f: person.fingerprint,
      iat: issuedAt,
      exp: issuedAt + config.sessionDays * 86400,
    })).toString('base64url');
    return cookie(`${payload}.${sign(payload)}`, config.sessionDays * 86400, secure);
  }

  const clear = ({ secure = false } = {}) => cookie('', 0, secure);

  function read(req) {
    const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
    if (!token) return null;
    const dot = token.indexOf('.');
    if (dot < 1) return null;
    const payload = token.slice(0, dot);
    const given = Buffer.from(token.slice(dot + 1));
    const expected = Buffer.from(sign(payload));
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
    let data;
    try { data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')); } catch { return null; }
    if (data?.v !== 1 || typeof data.exp !== 'number' || data.exp * 1000 <= now()) return null;
    const person = byName.get(String(data.n).toLowerCase());
    if (!person || person.fingerprint !== data.f) return null;   // code changed or removed
    return { name: person.name };
  }

  return { findPerson, issue, clear, read };
}
