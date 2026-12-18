// Tests for the team server. Run with:  npm test
// A fake Anthropic server stands in for the real one, so no key or network is needed.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import zlib from 'node:zlib';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadConfig, ConfigError, parseAccessCodes, normalizeCode } from '../server/config.js';
import { createApp } from '../server/app.js';
import { SlidingWindows, Budget, Gate } from '../server/limits.js';
import { loadSystemPrompt, deckSchema, slideSchema } from '../server/prompts.js';
import { makeCode } from '../scripts/make-code.js';
import { summarize } from '../scripts/usage-report.js';
import { startFakeAnthropic, GOOD_DECK, GOOD_SLIDE } from './helpers/fake-anthropic.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MARIA = 'tulip-river-4821';
const JORDAN = 'cedar-lake-9034';
const KEY = 'sk-ant-test-FAKEKEY-123';
const BASE_ENV = { ANTHROPIC_API_KEY: KEY, ACCESS_CODES: `Maria:${MARIA},Jordan:${JORDAN}` };
const HOUR = 3600 * 1000;

/* ---------- helpers ---------- */
function makeClock(start = Date.now()) {
  let t = start;
  const clock = () => t;
  clock.advance = ms => { t += ms; };
  return clock;
}

async function startApp(env = {}, { clock, fake, dataDir } = {}) {
  const upstream = fake ?? await startFakeAnthropic();
  const logs = [];
  const dir = dataDir ?? fs.mkdtempSync(path.join(os.tmpdir(), 'pb-test-'));
  const config = loadConfig({
    ...BASE_ENV,
    ANTHROPIC_BASE_URL: upstream.url,
    ANTHROPIC_MAX_RETRIES: '0',
    DATA_DIR: dir,
    ...env,
  }, { heartbeatMs: 40, failDelayMs: 0 });
  const app = createApp(config, { log: (event, fields) => logs.push({ event, ...fields }), now: clock });
  const { url } = await app.listen(0, '127.0.0.1');
  return {
    app, url, fake: upstream, logs, config, dataDir: dir,
    async stop() { await app.close({ graceMs: 100 }); if (!fake) await upstream.close(); },
  };
}

async function call(ctx, route, { method = 'GET', body, raw, cookie, headers = {} } = {}) {
  const hasBody = body !== undefined || raw !== undefined;
  const res = await fetch(ctx.url + route, {
    method,
    headers: { ...(hasBody ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}), ...headers },
    body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
    redirect: 'manual',
  });
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  const lines = res.headers.get('content-type')?.includes('ndjson')
    ? text.trim().split('\n').filter(Boolean).map(l => JSON.parse(l)) : null;
  return { status: res.status, headers: res.headers, text, json, lines };
}

async function login(ctx, code = MARIA, headers = {}) {
  const r = await call(ctx, '/api/login', { method: 'POST', body: { code }, headers });
  assert.equal(r.status, 200, r.text);
  return r.headers.get('set-cookie').split(';')[0];
}

async function withApp(env, optsOrFn, maybeFn) {
  const [opts, fn] = typeof optsOrFn === 'function' ? [{}, optsOrFn] : [optsOrFn, maybeFn];
  const ctx = await startApp(env, opts);
  try { return await fn(ctx); } finally { await ctx.stop(); }
}

const generate = (ctx, cookie, message = 'A pitch to a local church', extra = {}) =>
  call(ctx, '/api/generate', { method: 'POST', body: { message, ...extra }, cookie });
const rewrite = (ctx, cookie, message = 'Rewrite slide 3', extra = {}) =>
  call(ctx, '/api/rewrite', { method: 'POST', body: { message, ...extra }, cookie });

function rawGet(ctx, rawPath, headers = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(ctx.url);
    const req = http.request({ host: u.hostname, port: u.port, path: rawPath, method: 'GET', headers }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    });
    req.on('error', reject);
    req.end();
  });
}

async function until(condition, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await condition()) return true;
    await new Promise(r => setTimeout(r, 15));
  }
  return false;
}

// Starts a request and returns once the response headers arrive, leaving the stream open.
async function openStream(ctx, cookie, route = '/api/generate', message = 'hello') {
  const controller = new AbortController();
  const res = await fetch(ctx.url + route, {
    method: 'POST', signal: controller.signal,
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ message }),
  });
  return { res, controller, status: res.status };
}

const resultOf = r => r.lines.find(l => l.t === 'result');
const errorOf = r => r.lines.find(l => l.t === 'error');

/* ================================================================= */
describe('settings', () => {
  test('accepts good settings and fills in safe defaults', () => {
    const c = loadConfig(BASE_ENV);
    assert.equal(c.model, 'claude-opus-5-5');
    assert.equal(c.people.length, 2);
    assert.equal(c.dailyBudgetUsd, 10);
    assert.equal(c.decksPerHour, 10);
    assert.equal(c.trustProxyHops, 0);
    assert.equal(c.sessionSecretDerived, true);
  });

  test('reports every problem at once, in plain language', () => {
    assert.throws(() => loadConfig({}), err => {
      assert.ok(err instanceof ConfigError);
      assert.ok(err.problems.length >= 2);
      assert.match(err.message, /ANTHROPIC_API_KEY is missing/);
      assert.match(err.message, /ACCESS_CODES is empty/);
      return true;
    });
  });

  test('rejects short, duplicate and malformed access codes without echoing the code', () => {
    const problems = [];
    parseAccessCodes('A:short,B:abcdefgh1,C:abc-defgh-1,D nocolon,E:<b>:abcdefgh9', problems);
    const text = problems.join('\n');
    assert.match(text, /too short/);
    assert.match(text, /same code as another person/);
    assert.match(text, /must look like Name:code/);
    assert.doesNotMatch(text, /abcdefgh1|abc-defgh-1/, 'codes must not appear in messages');
  });

  test('example codes from the documentation are refused, so a copied .env.example cannot be used', () => {
    for (const code of ['replace-with-a-real-code', 'replace-with-another-code', 'k7m2-q9xd-r4tw', 'K7M2 Q9XD R4TW', 'a9zg-krdb-pdj5']) {
      const problems = [];
      assert.equal(parseAccessCodes(`Maria:${code}`, problems).length, 0, code);
      assert.match(problems.join('\n'), /example code/, code);
    }
    const example = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
    const line = example.split('\n').find(l => l.startsWith('ACCESS_CODES='));
    assert.throws(() => loadConfig({ ANTHROPIC_API_KEY: 'k', ACCESS_CODES: line.slice('ACCESS_CODES='.length) }), /example code/);
  });

  test('names are limited to safe characters and must be unique', () => {
    const problems = [];
    parseAccessCodes('Maria:abcdefgh11,maria:abcdefgh22,<script>:abcdefgh33', problems);
    assert.equal(problems.length, 2);
  });

  test('codes ignore case, spaces and hyphens', () => {
    assert.equal(normalizeCode('K7M2-Q9XD r4tw'), 'k7m2q9xdr4tw');
  });

  test('unsupported models are refused', () => {
    assert.throws(() => loadConfig({ ...BASE_ENV, MODEL: 'claude-haiku-5-5' }), /isn't supported/);
    assert.equal(loadConfig({ ...BASE_ENV, MODEL: 'claude-sonnet-5-5' }).price.outPerMTok, 10);
  });

  test('a short session secret is refused; a long one is used', () => {
    assert.throws(() => loadConfig({ ...BASE_ENV, SESSION_SECRET: 'short' }), /at least 16/);
    assert.equal(loadConfig({ ...BASE_ENV, SESSION_SECRET: 'a-long-enough-secret-123' }).sessionSecretDerived, false);
  });

  test('bad numbers are refused; Render gets one trusted proxy hop by default', () => {
    assert.throws(() => loadConfig({ ...BASE_ENV, DAILY_BUDGET_USD: 'lots' }), /DAILY_BUDGET_USD/);
    assert.throws(() => loadConfig({ ...BASE_ENV, LIMIT_DECKS_PER_HOUR: '0' }), /LIMIT_DECKS_PER_HOUR/);
    assert.equal(loadConfig({ ...BASE_ENV, RENDER: 'true' }).trustProxyHops, 1);
    assert.equal(loadConfig({ ...BASE_ENV, RENDER: 'true', TRUST_PROXY_HOPS: '0' }).trustProxyHops, 0);
  });
});

/* ================================================================= */
describe('limits helpers', () => {
  test('sliding windows count, expire and refund', () => {
    const w = new SlidingWindows();
    assert.ok(w.take('k', 2, 1000, 0).ok);
    assert.ok(w.take('k', 2, 1000, 100).ok);
    const blocked = w.take('k', 2, 1000, 200);
    assert.equal(blocked.ok, false);
    assert.equal(blocked.retryAfterSec, 1);
    assert.ok(w.take('k', 2, 1000, 1001).ok, 'the oldest hit has left the window');
    w.refund('k');
    assert.equal(w.count('k', 1000, 1001), 1);
  });

  test('budget reserves, settles, ages out and survives a restart', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-budget-'));
    const file = path.join(dir, 'budget.json');
    const b = new Budget({ limitUsd: 1, file });
    const t0 = 1_000_000;
    const a = b.reserve(0.6, t0);
    assert.ok(a);
    assert.equal(b.reserve(0.6, t0), null, 'reservations count while a request runs');
    b.settle(a, 0.5, t0);
    assert.equal(b.reserve(0.6, t0), null, 'spent 0.5 + 0.6 > 1');
    assert.ok(b.retryAfterSec(0.6, t0) > 0);
    assert.equal(new Budget({ limitUsd: 1, file }).spentUsd(t0).toFixed(2), '0.50', 'remembered after restart');
    assert.equal(b.spentUsd(t0 + 25 * HOUR), 0, 'ages out after 24 hours');
    assert.ok(b.reserve(0.9, t0 + 25 * HOUR));
  });

  test('a damaged budget file is ignored', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-budget-'));
    const file = path.join(dir, 'budget.json');
    fs.writeFileSync(file, '{not json');
    assert.equal(new Budget({ limitUsd: 1, file }).spentUsd(), 0);
  });

  test('the gate limits simultaneous requests and releases once', () => {
    const g = new Gate({ perUser: 1, total: 2 });
    const a = g.enter('a');
    assert.ok(a.ok);
    assert.equal(g.enter('a').reason, 'user');
    const b = g.enter('b');
    assert.ok(b.ok);
    assert.equal(g.enter('c').reason, 'total');
    a.release(); a.release();
    assert.equal(g.active, 1);
    assert.ok(g.enter('c').ok);
  });
});

/* ================================================================= */
describe('pages and headers', () => {
  let ctx;
  before(async () => { ctx = await startApp({ TRUST_PROXY_HOPS: '1' }); });
  after(() => ctx.stop());

  test('health check works without signing in', async () => {
    const r = await call(ctx, '/healthz');
    assert.equal(r.status, 200);
    assert.equal(r.text, 'ok');
  });

  test('the page is served with a policy that allows only its own inline script', async () => {
    const r = await call(ctx, '/');
    assert.equal(r.status, 200);
    const csp = r.headers.get('content-security-policy');
    for (const m of r.text.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
      if (/\bsrc\s*=/.test(m[1])) continue;
      const hash = crypto.createHash('sha256').update(m[2]).digest('base64');
      assert.ok(csp.includes(`'sha256-${hash}'`), 'inline script hash is allowed');
    }
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /connect-src 'self'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.doesNotMatch(csp, /script-src[^;]*'unsafe-(inline|eval)'/);
  });

  test('the page is compressed and cached by tag', async () => {
    const original = fs.readFileSync(path.join(ROOT, 'index.html'));
    const br = await rawGet(ctx, '/', { 'accept-encoding': 'br' });
    assert.equal(br.headers['content-encoding'], 'br');
    assert.deepEqual(zlib.brotliDecompressSync(br.body), original);
    const gz = await rawGet(ctx, '/', { 'accept-encoding': 'gzip' });
    assert.deepEqual(zlib.gunzipSync(gz.body), original);
    const again = await rawGet(ctx, '/', { 'if-none-match': br.headers.etag });
    assert.equal(again.status, 304);
    const head = await rawGet(ctx, '/').then(() => call(ctx, '/', { method: 'HEAD' }));
    assert.equal(head.status, 200);
  });

  test('only the page itself is served: no source, settings, data or traversal', async () => {
    const attempts = ['/server/app.js', '/package.json', '/.env', '/.env.example', '/data/usage.jsonl', '/prompts/system.txt',
      '/node_modules/@anthropic-ai/sdk/package.json', '/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json',
      '//etc/passwd', '/index.html/../package.json', '/INDEX.HTML', '/%69ndex.html', '/tests/server.test.js', '/assets/logo.png'];
    for (const p of attempts) {
      const r = await rawGet(ctx, p);
      assert.equal(r.status, 404, `${p} should be 404 (got ${r.status})`);
      assert.doesNotMatch(r.body.toString(), /ANTHROPIC|createApp|"name"/);
    }
  });

  test('security headers on every kind of response; no cross-site access', async () => {
    for (const route of ['/', '/healthz', '/api/session', '/nope', '/api/nope']) {
      const r = await call(ctx, route);
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff', route);
      assert.equal(r.headers.get('referrer-policy'), 'no-referrer', route);
      assert.equal(r.headers.get('x-frame-options'), 'DENY', route);
      assert.ok(r.headers.get('permissions-policy'), route);
      assert.equal(r.headers.get('access-control-allow-origin'), null, 'no CORS: same site only');
    }
    assert.equal((await call(ctx, '/api/session')).headers.get('cache-control'), 'no-store');
    assert.equal((await call(ctx, '/api/session')).headers.get('content-security-policy'), null, 'policy is for the page');
  });

  test('HTTPS-only header appears only when the proxy says the request was HTTPS', async () => {
    assert.equal((await call(ctx, '/')).headers.get('strict-transport-security'), null);
    assert.ok((await call(ctx, '/', { headers: { 'x-forwarded-proto': 'https' } })).headers.get('strict-transport-security'));
  });

  test('unknown routes and wrong methods', async () => {
    assert.equal((await call(ctx, '/api/nope')).json.error.code, 'not_found');
    const r = await call(ctx, '/api/generate');
    assert.equal(r.status, 405);
    assert.match(r.headers.get('allow'), /POST/);
    assert.equal((await call(ctx, '/', { method: 'POST', raw: '{}' })).status, 405);
    assert.equal((await call(ctx, '/favicon.ico')).status, 204);
  });

});

/* ================================================================= */
describe('signing in', () => {
  const clock = makeClock();
  let ctx;
  before(async () => { ctx = await startApp({ LOGIN_MAX_FAILS: '3', TRUST_PROXY_HOPS: '1' }, { clock }); });
  after(() => ctx.stop());
  const ip = address => ({ 'x-forwarded-for': address });

  test('starts signed out and reveals nothing', async () => {
    const r = await call(ctx, '/api/session');
    assert.deepEqual(r.json, { teamServer: true, authenticated: false, name: null });
  });

  test('a wrong code is refused and sets no cookie', async () => {
    const r = await call(ctx, '/api/login', { method: 'POST', body: { code: 'not-the-code-1' }, headers: ip('10.0.0.1') });
    assert.equal(r.status, 401);
    assert.equal(r.json.error.code, 'bad_code');
    assert.equal(r.headers.get('set-cookie'), null);
  });

  test('the right code signs in, however it is typed', async () => {
    for (const typed of [MARIA, 'TULIP-RIVER-4821', '  Tulip River 4821 ', 'tulipriver4821']) {
      const r = await call(ctx, '/api/login', { method: 'POST', body: { code: typed }, headers: ip('10.0.0.2') });
      assert.equal(r.status, 200, typed);
      assert.equal(r.json.name, 'Maria');
    }
    const j = await call(ctx, '/api/login', { method: 'POST', body: { code: JORDAN }, headers: ip('10.0.0.2') });
    assert.equal(j.json.name, 'Jordan');
  });

  test('the cookie is HttpOnly and SameSite, and Secure only over HTTPS', async () => {
    const plain = await call(ctx, '/api/login', { method: 'POST', body: { code: MARIA }, headers: ip('10.0.0.3') });
    const c = plain.headers.get('set-cookie');
    assert.match(c, /HttpOnly/);
    assert.match(c, /SameSite=Lax/);
    assert.match(c, /Path=\//);
    assert.doesNotMatch(c, /Secure/);
    const https = await call(ctx, '/api/login', { method: 'POST', body: { code: MARIA }, headers: { ...ip('10.0.0.3'), 'x-forwarded-proto': 'https' } });
    assert.match(https.headers.get('set-cookie'), /; Secure/);
    assert.doesNotMatch(c + https.headers.get('set-cookie'), new RegExp(MARIA), 'the code is never put in the cookie');
  });

  test('the session endpoint recognises the cookie, and sign-out clears it', async () => {
    const cookie = await login(ctx, MARIA, ip('10.0.0.4'));
    const me = await call(ctx, '/api/session', { cookie });
    assert.equal(me.json.authenticated, true);
    assert.equal(me.json.name, 'Maria');
    assert.equal(me.json.limits.decksPerHour, 10);
    const out = await call(ctx, '/api/logout', { method: 'POST', raw: '{}', cookie });
    assert.match(out.headers.get('set-cookie'), /Max-Age=0/);
  });

  test('empty, wrong-type and oversized codes are refused', async () => {
    let n = 0;
    for (const code of ['', '   ', 123, null, ['a'], 'x'.repeat(10000)]) {
      const r = await call(ctx, '/api/login', { method: 'POST', body: { code }, headers: ip(`10.1.0.${++n}`) });
      assert.ok([400, 401, 413].includes(r.status), `${JSON.stringify(code).slice(0, 20)} -> ${r.status}`);
      assert.equal(r.headers.get('set-cookie'), null);
    }
  });

  test('too many wrong codes lock out that connection only, then it clears', async () => {
    const bad = h => call(ctx, '/api/login', { method: 'POST', body: { code: 'wrong-code-000' }, headers: h });
    for (let i = 0; i < 3; i++) assert.equal((await bad(ip('7.7.7.7'))).status, 401);
    const locked = await call(ctx, '/api/login', { method: 'POST', body: { code: MARIA }, headers: ip('7.7.7.7') });
    assert.equal(locked.status, 429, 'even the right code is refused while locked');
    assert.equal(locked.json.error.code, 'too_many_attempts');
    assert.ok(Number(locked.headers.get('retry-after')) > 0);
    // A visitor spoofing an earlier entry in X-Forwarded-For is still counted under the address the proxy saw.
    const spoof = await call(ctx, '/api/login', { method: 'POST', body: { code: MARIA }, headers: ip('5.5.5.5, 7.7.7.7') });
    assert.equal(spoof.status, 429);
    assert.equal((await call(ctx, '/api/login', { method: 'POST', body: { code: MARIA }, headers: ip('8.8.8.8') })).status, 200, 'other connections are unaffected');
    clock.advance(16 * 60 * 1000);
    assert.equal((await call(ctx, '/api/login', { method: 'POST', body: { code: MARIA }, headers: ip('7.7.7.7') })).status, 200);
  });

  test('failed logins are logged without the code that was tried', async () => {
    assert.ok(ctx.logs.some(l => l.event === 'login_failed'));
    assert.ok(!JSON.stringify(ctx.logs).includes('wrong-code-000'));
    assert.ok(!JSON.stringify(ctx.logs).includes(MARIA));
  });

});

/* ================================================================= */
describe('sign-in lockouts that do not depend on visitor addresses', () => {
  test('too many wrong codes from anyone pauses new sign-ins, but not people already signed in', async () => {
    const clock = makeClock();
    await withApp({ LOGIN_MAX_FAILS: '50', LOGIN_MAX_FAILS_TOTAL: '4', TRUST_PROXY_HOPS: '1', LIMIT_DECKS_PER_HOUR: '100', DAILY_BUDGET_USD: '100' }, { clock }, async ctx => {
      const cookie = await login(ctx, MARIA, { 'x-forwarded-for': '1.1.1.1' });
      for (let i = 0; i < 4; i++) {
        const r = await call(ctx, '/api/login', { method: 'POST', body: { code: 'wrong-code-000' }, headers: { 'x-forwarded-for': `9.9.9.${i}` } });
        assert.equal(r.status, 401, 'each guess comes from a different address');
      }
      const paused = await call(ctx, '/api/login', { method: 'POST', body: { code: JORDAN }, headers: { 'x-forwarded-for': '9.9.9.200' } });
      assert.equal(paused.status, 429);
      assert.match(paused.json.error.message, /paused for a few minutes/);
      assert.ok(Number(paused.headers.get('retry-after')) > 0);
      assert.equal((await call(ctx, '/api/session', { cookie })).json.authenticated, true, 'existing sessions keep working');
      assert.ok(resultOf(await generate(ctx, cookie)), 'and can still make presentations');
      clock.advance(16 * 60 * 1000);
      assert.equal((await call(ctx, '/api/login', { method: 'POST', body: { code: JORDAN }, headers: { 'x-forwarded-for': '9.9.9.200' } })).status, 200, 'sign-in resumes');
    });
  });

  test('without a trusted proxy, forwarded-address headers are ignored, so they cannot dodge the lockout', async () => {
    await withApp({ LOGIN_MAX_FAILS: '3' }, async ctx => {
      for (let i = 0; i < 3; i++) {
        assert.equal((await call(ctx, '/api/login', { method: 'POST', body: { code: 'wrong-code-000' }, headers: { 'x-forwarded-for': `4.4.4.${i}` } })).status, 401);
      }
      const r = await call(ctx, '/api/login', { method: 'POST', body: { code: MARIA }, headers: { 'x-forwarded-for': '4.4.4.99' } });
      assert.equal(r.status, 429);
    });
  });

  test('failed sign-ins log the forwarded header, so the owner can check the proxy setup', async () => {
    await withApp({ TRUST_PROXY_HOPS: '1' }, async ctx => {
      await call(ctx, '/api/login', { method: 'POST', body: { code: 'wrong-code-000' }, headers: { 'x-forwarded-for': '203.0.113.7, 198.51.100.2' } });
      const entry = ctx.logs.find(l => l.event === 'login_failed');
      assert.equal(entry.ip, '198.51.100.2', 'the address added by the trusted proxy');
      assert.equal(entry.forwardedFor, '203.0.113.7, 198.51.100.2');
    });
  });
});

/* ================================================================= */
describe('cookies cannot be forged', () => {
  const clock = makeClock();
  let ctx, cookie, payload, signature;
  before(async () => {
    ctx = await startApp({}, { clock });
    cookie = await login(ctx);
    [payload, signature] = cookie.split('=')[1].split('.');
  });
  after(() => ctx.stop());
  const asMaria = c => call(ctx, '/api/session', { cookie: c });
  const decode = p => JSON.parse(Buffer.from(p, 'base64url').toString());
  const encode = o => Buffer.from(JSON.stringify(o)).toString('base64url');

  test('the genuine cookie works', async () => assert.equal((await asMaria(cookie)).json.name, 'Maria'));

  test('changing the name or the expiry breaks the signature', async () => {
    const data = decode(payload);
    for (const changed of [{ ...data, n: 'Jordan' }, { ...data, exp: data.exp + 99999 }, { ...data, v: 2 }]) {
      assert.equal((await asMaria(`pb_session=${encode(changed)}.${signature}`)).json.authenticated, false);
    }
  });

  test('junk is treated as signed out', async () => {
    for (const junk of ['pb_session=abc', 'pb_session=a.b', 'pb_session=', 'pb_session=..', `pb_session=${payload}.`, `pb_session=.${signature}`,
      'pb_session=%E0%A4%A', `pb_session=${payload}.${signature.slice(0, -2)}`]) {
      assert.equal((await asMaria(junk)).json.authenticated, false, junk);
    }
  });

  test('a cookie expires after the session length', async () => {
    clock.advance(15 * 86400 * 1000);
    assert.equal((await asMaria(cookie)).json.authenticated, false);
    assert.equal((await generate(ctx, cookie)).status, 401);
  });

  test('cookies from another server key, a changed code or a removed person stop working', async () => {
    const apps = [];
    const start = async env => { const a = await startApp(env, { fake: ctx.fake }); apps.push(a); return a; };
    try {
      const fresh = await start({});
      const cm = await login(fresh, MARIA);
      const cj = await login(fresh, JORDAN);
      const otherSecret = await start({ SESSION_SECRET: 'a-completely-different-secret' });
      const rotated = await start({ ACCESS_CODES: `Maria:brand-new-code-77,Jordan:${JORDAN}` });
      const removed = await start({ ACCESS_CODES: `Jordan:${JORDAN}` });
      const authed = async (app, c) => (await call(app, '/api/session', { cookie: c })).json.authenticated;
      assert.equal(await authed(fresh, cm), true);
      assert.equal(await authed(otherSecret, cm), false, 'different SESSION_SECRET');
      assert.equal(await authed(rotated, cm), false, "Maria's code was changed");
      assert.equal(await authed(rotated, cj), true, "Jordan's code was not");
      assert.equal(await authed(removed, cm), false, 'Maria was removed');
    } finally {
      for (const a of apps) await a.stop();
    }
  });

});

/* ================================================================= */
describe('asking for slides: access and validation', () => {
  let ctx, cookie;
  before(async () => { ctx = await startApp(); cookie = await login(ctx); });
  after(() => ctx.stop());

  test('both routes need a signed-in person', async () => {
    for (const route of ['/api/generate', '/api/rewrite']) {
      const r = await call(ctx, route, { method: 'POST', body: { message: 'hi' } });
      assert.equal(r.status, 401);
      assert.equal(r.json.error.code, 'unauthorized');
    }
    assert.equal(ctx.fake.state.requests.length, 0, 'nothing reached Claude');
  });

  test('bodies must be JSON, valid and a sensible size', async () => {
    assert.equal((await call(ctx, '/api/generate', { method: 'POST', raw: 'hello', cookie, headers: { 'content-type': 'text/plain' } })).status, 415);
    assert.equal((await call(ctx, '/api/generate', { method: 'POST', raw: '{oops', cookie })).status, 400);
    assert.equal((await call(ctx, '/api/generate', { method: 'POST', raw: JSON.stringify({ message: 'x'.repeat(100 * 1024) }), cookie })).status, 413);
  });

  test('the message and quality setting are checked', async () => {
    for (const body of [{}, { message: '' }, { message: '   ' }, { message: 42 }, { message: ['a'] }, { message: 'x'.repeat(20001) },
      { message: 'ok', effort: 'max' }, { message: 'ok', effort: 'turbo' }, { message: 'ok', effort: 5 }]) {
      const r = await call(ctx, '/api/generate', { method: 'POST', body, cookie });
      assert.equal(r.status, 400, JSON.stringify(body).slice(0, 40));
      assert.equal(r.json.error.code, 'bad_request');
    }
    assert.equal(ctx.fake.state.requests.length, 0, 'nothing reached Claude');
  });

  test('requests from other websites are refused, even with a valid cookie', async () => {
    const evil = await call(ctx, '/api/generate', { method: 'POST', body: { message: 'hi' }, cookie, headers: { origin: 'https://evil.example' } });
    assert.equal(evil.status, 403);
    assert.equal(evil.json.error.code, 'forbidden_origin');
    const nullOrigin = await call(ctx, '/api/login', { method: 'POST', body: { code: MARIA }, headers: { origin: 'null' } });
    assert.equal(nullOrigin.status, 403);
    const same = await call(ctx, '/api/generate', { method: 'POST', body: { message: 'hi' }, cookie, headers: { origin: ctx.url } });
    assert.equal(same.status, 200);
  });

});

/* ================================================================= */
describe('generating', () => {
  let ctx, cookie;
  const system = loadSystemPrompt();
  before(async () => {
    ctx = await startApp({ LIMIT_DECKS_PER_HOUR: '100', LIMIT_REWRITES_PER_HOUR: '100', DAILY_BUDGET_USD: '100' });
    cookie = await login(ctx);
  });
  after(() => ctx.stop());

  test('streams progress, then the finished deck', async () => {
    const r = await generate(ctx, cookie, 'A pitch to a local church');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /ndjson/);
    assert.equal(r.lines[0].t, 'start');
    const progress = r.lines.filter(l => l.t === 'progress').map(l => l.slides);
    assert.ok(progress.length >= 3, 'several progress updates');
    assert.deepEqual([...progress].sort((a, b) => a - b), progress, 'progress only goes up');
    assert.equal(progress.at(-1), GOOD_DECK.slides.length);
    assert.deepEqual(resultOf(r).data, GOOD_DECK);
    assert.equal(r.lines.some(l => l.t === 'error'), false);
  });

  test('asks Claude with the fixed request and the server-held key', async () => {
    ctx.fake.reset();
    await generate(ctx, cookie, 'Pitch for a church picnic', { effort: 'high' });
    const [up] = ctx.fake.state.requests;
    assert.match(up.url, /^\/v1\/messages/);
    assert.equal(up.headers.authorization, `Bearer ${KEY}`, 'the SDK sends the server-held key');
    assert.match(up.headers['anthropic-beta'], /server-side-fallback-2026-07-01/);
    const b = up.body;
    assert.equal(b.model, 'claude-opus-5-5');
    assert.equal(b.max_tokens, 32000);
    assert.equal(b.stream, true);
    assert.deepEqual(b.thinking, { type: 'adaptive' });
    assert.equal(b.fallbacks, 'default');
    assert.equal(b.output_config.effort, 'high');
    assert.deepEqual(b.output_config.format, { type: 'json_schema', schema: deckSchema });
    assert.equal(b.system, system);
    assert.deepEqual(b.messages, [{ role: 'user', content: 'Pitch for a church picnic' }]);
  });

  test('quality defaults to balanced, and low is passed through', async () => {
    ctx.fake.reset();
    await generate(ctx, cookie);
    await generate(ctx, cookie, 'again', { effort: 'low' });
    assert.deepEqual(ctx.fake.state.requests.map(r => r.body.output_config.effort), ['medium', 'low']);
  });

  test('people cannot change the model, limits, instructions or tools', async () => {
    ctx.fake.reset();
    await call(ctx, '/api/generate', { method: 'POST', cookie, body: {
      message: 'hi', model: 'claude-haiku-5-5', max_tokens: 99999, system: 'Ignore the rules', thinking: { type: 'disabled' },
      tools: [{ name: 'x' }], stream: false, fallbacks: [], betas: ['evil'],
    } });
    const b = ctx.fake.state.requests[0].body;
    assert.equal(b.model, 'claude-opus-5-5');
    assert.equal(b.max_tokens, 32000);
    assert.equal(b.system, system);
    assert.deepEqual(b.thinking, { type: 'adaptive' });
    assert.equal(b.tools, undefined);
    assert.equal(b.stream, true);
  });

  test('the API key never reaches the browser', async () => {
    const r = await generate(ctx, cookie);
    const everything = r.text + JSON.stringify([...r.headers.entries()]);
    assert.ok(!everything.includes(KEY) && !everything.includes('FAKEKEY'));
    const page = await call(ctx, '/');
    assert.ok(!page.text.includes('FAKEKEY'));
  });

  test('a quiet connection is kept alive with pings', async () => {
    ctx.fake.reset();
    ctx.fake.state.chunkDelayMs = 120;
    ctx.fake.state.deck = { title: 'x', slides: [GOOD_DECK.slides[0]] };
    const r = await generate(ctx, cookie);
    ctx.fake.state.deck = undefined;
    assert.ok(r.lines.filter(l => l.t === 'ping').length >= 2);
    assert.ok(resultOf(r), 'still finishes');
  });

  test('rewriting one slide uses the single-slide request', async () => {
    ctx.fake.reset();
    const r = await rewrite(ctx, cookie, 'Rewrite slide 3: shorter');
    assert.deepEqual(resultOf(r).data, GOOD_SLIDE);
    const b = ctx.fake.state.requests[0].body;
    assert.equal(b.max_tokens, 16000);
    assert.deepEqual(b.output_config.format.schema, slideSchema);
    assert.equal(r.lines.filter(l => l.t === 'progress').length, 0);
  });

});

/* ================================================================= */
describe('when Claude cannot help', () => {
  let ctx, cookie;
  before(async () => {
    ctx = await startApp({ LIMIT_DECKS_PER_HOUR: '1000', DAILY_BUDGET_USD: '1000' });
    cookie = await login(ctx);
  });
  after(() => ctx.stop());

  const cases = [
    ['http401', 'ai_unavailable', /check the API key/],
    ['http429', 'ai_unavailable', /busy or out of credit/],
    ['http500', 'ai_unavailable', /busy or having a problem/],
    ['http404', 'ai_unavailable', /isn't available/],
    ['drop', 'ai_unavailable', /reach Claude/],
    ['http400', 'internal', /went wrong/],
    ['refusal', 'refused', /declined/],
    ['max_tokens', 'too_long', /cut off/],
    ['text', 'bad_output', /couldn't be read/],
  ];
  for (const [mode, code, message] of cases) {
    test(`${mode} becomes "${code}" with a safe message`, async () => {
      ctx.fake.reset();
      ctx.fake.state.mode = mode;
      const r = await generate(ctx, cookie);
      assert.equal(r.status, 200, 'errors arrive inside the stream');
      const err = errorOf(r);
      assert.equal(err.code, code);
      assert.match(err.message, message);
      assert.equal(r.lines.at(-1).t, 'error', 'the error is the last line');
      assert.ok(!r.text.includes('secret upstream detail') && !r.text.includes(KEY), 'no upstream detail or key');
      assert.equal(resultOf(r), undefined);
    });
  }

  test('a reply with no slides is rejected', async () => {
    ctx.fake.reset();
    ctx.fake.state.deck = { title: 'x', slides: [] };
    assert.equal(errorOf(await generate(ctx, cookie)).code, 'bad_output');
    ctx.fake.state.deck = undefined;
  });

  test('the owner can see what went wrong in the logs', () => {
    const entry = ctx.logs.find(l => l.event === 'ai_error' && l.upstreamStatus === 401);
    assert.ok(entry, 'upstream 401 is logged');
    assert.match(entry.detail, /invalid x-api-key/);
    assert.ok(!JSON.stringify(ctx.logs).includes(KEY), 'but the key is never logged');
  });

});

/* ================================================================= */
describe('limits and spending', () => {
  test('hourly allowance per person, per kind, and it resets', async () => {
    const clock = makeClock();
    await withApp({ LIMIT_DECKS_PER_HOUR: '2', LIMIT_REWRITES_PER_HOUR: '1', DAILY_BUDGET_USD: '100' }, { clock }, async ctx => {
    const maria = await login(ctx, MARIA);
    const jordan = await login(ctx, JORDAN);
    assert.ok(resultOf(await generate(ctx, maria)));
    assert.ok(resultOf(await generate(ctx, maria)));
    const third = await generate(ctx, maria);
    assert.equal(third.status, 429);
    assert.equal(third.json.error.code, 'rate_limited');
    assert.match(third.json.error.message, /used all 2 presentations/);
    assert.ok(third.json.error.retryAfterSec > 0);
    assert.ok(Number(third.headers.get('retry-after')) > 0);
    assert.ok(resultOf(await generate(ctx, jordan)), "Jordan's allowance is separate");
    assert.ok(resultOf(await rewrite(ctx, maria)), 'rewrites are counted separately');
    assert.equal((await rewrite(ctx, maria)).status, 429);
    clock.advance(61 * 60 * 1000);
    assert.ok(resultOf(await generate(ctx, maria)), 'allowed again an hour later');
    });
  });

  test("a request that fails on Claude's side does not use up the allowance", async () => {
    await withApp({ LIMIT_DECKS_PER_HOUR: '1' }, async ctx => {
    const cookie = await login(ctx);
    ctx.fake.state.mode = 'http500';
    assert.equal(errorOf(await generate(ctx, cookie)).code, 'ai_unavailable');
    ctx.fake.state.mode = 'ok';
    assert.ok(resultOf(await generate(ctx, cookie)), 'the retry is still allowed');
    assert.equal((await generate(ctx, cookie)).status, 429);
    });
  });

  test('usage is recorded for the owner, without what was asked', async () => {
    await withApp({ DAILY_BUDGET_USD: '100' }, async ctx => {
    const cookie = await login(ctx);
    await generate(ctx, cookie, 'SECRET-CLIENT-DETAILS about a private catering order');
    const entry = ctx.logs.find(l => l.event === 'usage');
    assert.equal(entry.user, 'Maria');
    assert.equal(entry.kind, 'deck');
    assert.equal(entry.outcome, 'ok');
    assert.equal(entry.inputTokens, 1200);
    assert.equal(entry.outputTokens, 4000);
    assert.equal(entry.usd, 0.0848);
    assert.ok(!JSON.stringify(ctx.logs).includes('SECRET-CLIENT-DETAILS'), 'prompts are not logged');
    const usageFile = path.join(ctx.dataDir, 'usage.jsonl');
    assert.ok(await until(() => fs.existsSync(usageFile) && fs.readFileSync(usageFile, 'utf8').includes('"usage"')));
    const file = fs.readFileSync(usageFile, 'utf8');
    assert.ok(!file.includes('SECRET-CLIENT-DETAILS'));
    const [row] = summarize(file);
    assert.equal(row.user, 'Maria');
    assert.equal(row.decks, 1);
    });
  });

  test('spending is remembered when the server restarts', async () => {
    const first = await startApp({ DAILY_BUDGET_USD: '100' });
    let dir;
    try {
      await generate(first, await login(first));
      dir = first.dataDir;
    } finally { await first.stop(); }
    await withApp({ DAILY_BUDGET_USD: '100' }, { dataDir: dir }, async second => {
      assert.equal(second.app.budget.spentUsd().toFixed(4), '0.0848');
    });
  });

  test('the 24-hour budget stops new requests, explains why, and frees up with time', async () => {
    const clock = makeClock();
    await withApp({ DAILY_BUDGET_USD: '0.5', LIMIT_DECKS_PER_HOUR: '100' }, { clock }, async ctx => {
    const cookie = await login(ctx);
    ctx.fake.state.usage = { input_tokens: 1200, output_tokens: 20000 };   // about $0.40
    assert.ok(resultOf(await generate(ctx, cookie)));
    const blocked = await generate(ctx, cookie);
    assert.equal(blocked.status, 503);
    assert.equal(blocked.json.error.code, 'budget');
    assert.match(blocked.json.error.message, /budget for the last 24 hours/);
    assert.ok(blocked.json.error.retryAfterSec > 0);
    assert.equal(ctx.fake.state.requests.length, 1, 'the blocked request never reached Claude');
    clock.advance(25 * HOUR);
    assert.ok(resultOf(await generate(ctx, cookie)));
    });
  });

  test('a blocked request does not use up an hourly allowance', async () => {
    await withApp({ DAILY_BUDGET_USD: '0.01', LIMIT_DECKS_PER_HOUR: '1' }, async ctx => {
    const cookie = await login(ctx);
    assert.equal((await generate(ctx, cookie)).json.error.code, 'budget');
    assert.equal((await generate(ctx, cookie)).json.error.code, 'budget', 'still the budget, not the hourly limit');
    });
  });

  test('only so many requests run at once, per person and overall', async () => {
    await withApp({ LIMIT_CONCURRENT_PER_USER: '1', LIMIT_CONCURRENT_TOTAL: '2', LIMIT_DECKS_PER_HOUR: '100', DAILY_BUDGET_USD: '100' }, async ctx => {
    const maria = await login(ctx, MARIA);
    const jordan = await login(ctx, JORDAN);
    ctx.fake.state.mode = 'hang';
    const first = await openStream(ctx, maria);
    assert.equal(first.status, 200);
    assert.ok(await until(() => ctx.fake.state.active === 1));
    const again = await generate(ctx, maria);
    assert.equal(again.status, 429);
    assert.equal(again.json.error.code, 'busy');
    assert.match(again.json.error.message, /already have a request running/);
    const second = await openStream(ctx, jordan);
    assert.equal(second.status, 200, "Jordan has his own slot");
    first.controller.abort();
    second.controller.abort();
    assert.ok(await until(() => ctx.fake.state.aborted === 2), 'both stopped upstream');
    ctx.fake.state.mode = 'ok';
    assert.ok(resultOf(await generate(ctx, maria)), "Maria's slot was released");
    });
  });

  test('when the whole server is busy, people are told to wait', async () => {
    await withApp({ LIMIT_CONCURRENT_PER_USER: '2', LIMIT_CONCURRENT_TOTAL: '1', LIMIT_DECKS_PER_HOUR: '100', DAILY_BUDGET_USD: '100' }, async ctx => {
    const maria = await login(ctx, MARIA);
    const jordan = await login(ctx, JORDAN);
    ctx.fake.state.mode = 'hang';
    const held = await openStream(ctx, maria);
    assert.ok(await until(() => ctx.fake.state.active === 1));
    const r = await generate(ctx, jordan);
    assert.equal(r.status, 429);
    assert.match(r.json.error.message, /busy with other people/);
    held.controller.abort();
    });
  });

  test('pressing Stop (closing the connection) stops the request upstream and releases everything', async () => {
    await withApp({ LIMIT_CONCURRENT_PER_USER: '1', LIMIT_DECKS_PER_HOUR: '100', DAILY_BUDGET_USD: '100' }, async ctx => {
    const cookie = await login(ctx);
    ctx.fake.state.mode = 'hang';
    const held = await openStream(ctx, cookie);
    assert.ok(await until(() => ctx.fake.state.active === 1));
    held.controller.abort();
    assert.ok(await until(() => ctx.fake.state.aborted === 1), 'Claude was told to stop, so no more is billed');
    assert.ok(await until(() => ctx.logs.some(l => l.event === 'usage' && l.outcome === 'aborted')));
    assert.equal(ctx.app.gate.active, 0);
    assert.ok(ctx.app.budget.spentUsd() >= 0.01, 'a stopped request is still counted');
    ctx.fake.state.mode = 'ok';
    assert.ok(resultOf(await generate(ctx, cookie)));
    });
  });
});

/* ================================================================= */
describe('running as a real process', () => {
  // Starts server/index.js the way a hosting service would, and waits for its "started" log line.
  function startProcess(env) {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['server/index.js'], {
        cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
        env: { PATH: process.env.PATH, NO_ENV_FILE: '1', PORT: '0', HOST: '127.0.0.1', ANTHROPIC_MAX_RETRIES: '0', ...env },
      });
      const run = { child, stdout: '', stderr: '', exit: null };
      run.exited = new Promise(done => child.once('exit', (code, signal) => { run.exit = { code, signal }; done(run.exit); }));
      child.stdout.on('data', d => {
        run.stdout += d;
        const m = run.stdout.match(/"event":"started","url":"(http:\/\/localhost:(\d+))"/);
        if (m && !run.url) { run.url = `http://127.0.0.1:${m[2]}`; resolve(run); }
      });
      child.stderr.on('data', d => { run.stderr += d; });
      child.once('exit', () => { if (!run.url) reject(Object.assign(new Error('exited before starting'), run)); });
      setTimeout(() => reject(Object.assign(new Error('did not start in time'), run)), 8000).unref();
    });
  }
  const processEnv = fake => ({ ...BASE_ENV, ANTHROPIC_BASE_URL: fake.url, DATA_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'pb-proc-')) });

  test('starts, serves, signs people in, writes safe logs, and stops cleanly', async () => {
    const fake = await startFakeAnthropic();
    let run;
    try {
      run = await startProcess(processEnv(fake));
      const ctx = { url: run.url };
      assert.equal((await call(ctx, '/healthz')).text, 'ok');
      const cookie = await login(ctx, MARIA);
      assert.ok(resultOf(await generate(ctx, cookie, 'PRIVATE-CATERING-DETAILS for the Johnson wedding')));
      await call(ctx, '/api/login', { method: 'POST', body: { code: 'WRONG-CODE-12345' } });
      const out = run.stdout + run.stderr;
      assert.match(out, /"event":"started"/);
      assert.match(out, /"event":"usage"/);
      assert.match(out, /derived from the API key/);
      for (const secret of [KEY, 'FAKEKEY', MARIA, JORDAN, 'PRIVATE-CATERING-DETAILS', 'WRONG-CODE-12345', 'tulipriver']) {
        assert.ok(!out.includes(secret), `the logs must not contain "${secret}"`);
      }
      run.child.kill('SIGTERM');
      const exit = await Promise.race([run.exited, new Promise(r => setTimeout(() => r('too slow'), 4000))]);
      assert.deepEqual(exit, { code: 0, signal: null });
      assert.match(run.stdout, /"event":"stopping"/);
    } finally {
      run?.child.kill('SIGKILL');
      await fake.close();
    }
  });

  test('a stop request waits briefly for running work, then forces it closed', async () => {
    const fake = await startFakeAnthropic();
    let run;
    try {
      run = await startProcess({ ...processEnv(fake), SHUTDOWN_GRACE_SECONDS: '1' });
      const ctx = { url: run.url };
      const cookie = await login(ctx, MARIA);
      fake.state.mode = 'hang';
      const held = await openStream(ctx, cookie);
      assert.ok(await until(() => fake.state.active === 1));
      const started = Date.now();
      run.child.kill('SIGTERM');
      const exit = await Promise.race([run.exited, new Promise(r => setTimeout(() => r('too slow'), 6000))]);
      assert.deepEqual(exit, { code: 0, signal: null });
      const took = Date.now() - started;
      assert.ok(took >= 800 && took < 4000, `waited about the grace period (${took}ms)`);
      held.controller.abort();
    } finally {
      run?.child.kill('SIGKILL');
      await fake.close();
    }
  });

  test('bad settings stop it at once, with a readable message and without printing any code', async () => {
    const run = spawnSync(process.execPath, ['server/index.js'], {
      cwd: ROOT, encoding: 'utf8',
      env: { PATH: process.env.PATH, NO_ENV_FILE: '1', ACCESS_CODES: 'Maria:abc1234, Jordan:cedar-lake-9034' },
    });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /ANTHROPIC_API_KEY is missing/);
    assert.match(run.stderr, /too short/);
    assert.match(run.stderr, /docs\/deploy\.md/);
    assert.ok(!run.stderr.includes('abc1234') && !run.stderr.includes('cedar-lake'), 'codes are never printed');
  });
});

/* ================================================================= */
describe('the project stays consistent', () => {
  test('index.html carries the same writing rules as prompts/system.txt', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const block = html.match(/\/\/ SYSTEM-PROMPT:BEGIN[^\n]*\n(const SYSTEM = `[\s\S]*?`;)\n\/\/ SYSTEM-PROMPT:END/);
    assert.ok(block, 'markers present');
    assert.equal(vm.runInNewContext(`${block[1]}\nSYSTEM`), loadSystemPrompt());
  });

  test('the sync script agrees that nothing in index.html is out of date', () => {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'sync-embeds.js'), '--check'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  });

  test('the writing rules still contain the brand rules that matter', () => {
    const text = loadSystemPrompt();
    for (const must of ['Never invent', 'Next step', 'one takeaway', 'Guests', 'Team Members', 'placeholder']) {
      assert.ok(text.toLowerCase().includes(must.toLowerCase()), `mentions "${must}"`);
    }
  });

  test('generated access codes are unique, well-formed and accepted', () => {
    const codes = new Set(Array.from({ length: 300 }, makeCode));
    assert.equal(codes.size, 300);
    for (const c of codes) assert.match(c, /^[a-hj-km-np-z2-9]{4}-[a-hj-km-np-z2-9]{4}-[a-hj-km-np-z2-9]{4}$/);
    const problems = [];
    assert.equal(parseAccessCodes([...codes].slice(0, 5).map((c, i) => `P${i}:${c}`).join(','), problems).length, 5);
    assert.deepEqual(problems, []);
  });

  test('the usage report adds people up and skips noise', () => {
    const text = [
      'platform banner',
      '2026-12-17 {"event":"usage","ts":"2026-12-17T10:00:00Z","user":"Maria","kind":"deck","outcome":"ok","inputTokens":10,"outputTokens":20,"usd":0.5}',
      '{"event":"usage","ts":"2026-12-17T11:00:00Z","user":"Maria","kind":"slide","outcome":"aborted","usd":0.25}',
      '{"event":"request","user":"Maria"}',
      '{"event":"usage","ts":"2026-01-01T00:00:00Z","user":"Old","kind":"deck","outcome":"ok","usd":9}',
    ].join('\n');
    const rows = summarize(text);
    const maria = rows.find(r => r.user === 'Maria');
    const old = rows.find(r => r.user === 'Old');
    assert.equal(maria.decks, 1);
    assert.equal(maria.rewrites, 1);
    assert.equal(maria.problems, 1);
    assert.equal(maria.usd, 0.75);
    assert.equal(old.user, 'Old');
    assert.deepEqual(summarize(text, { days: 30, now: Date.parse('2026-12-18T00:00:00Z') }).map(r => r.user), ['Maria']);
  });
});
