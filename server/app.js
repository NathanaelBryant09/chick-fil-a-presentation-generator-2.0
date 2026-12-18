// The web server: serves the page, signs people in, and lets signed-in people ask Claude for slides
// without ever seeing the API key.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { createAuth } from './auth.js';
import { SlidingWindows, Budget, Gate } from './limits.js';
import { createClaude, AiError, kindSpec } from './claude.js';
import { loadSystemPrompt } from './prompts.js';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const MAX_BODY = 64 * 1024;
const MAX_MESSAGE_CHARS = 20000;
const EFFORTS = new Set(['low', 'medium', 'high']);

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

export function defaultLog(event, fields = {}) {
  process.stdout.write(JSON.stringify({ ts: new Date().toISOString(), event, ...fields }) + '\n');
}

function humanDuration(seconds) {
  if (seconds < 90) return seconds <= 1 ? 'a few seconds' : `${seconds} seconds`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 90) return `${minutes} minutes`;
  return `${Math.ceil(minutes / 60)} hours`;
}

export function clientIp(req, hops) {
  if (hops > 0) {
    const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',').map(s => s.trim()).filter(Boolean);
    if (forwarded.length) return forwarded[Math.max(0, forwarded.length - hops)];
  }
  return req.socket.remoteAddress ?? 'unknown';
}

function isSecure(req, hops) {
  if (req.socket.encrypted) return true;
  if (hops > 0) {
    const proto = String(req.headers['x-forwarded-proto'] ?? '').split(',')[0].trim().toLowerCase();
    return proto === 'https';
  }
  return false;
}

// Browsers send Origin on cross-site and same-site POSTs. Anything not from this same site is refused.
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === req.headers.host; } catch { return false; }
}

function buildCsp(html) {
  const hashes = [];
  const scripts = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = scripts.exec(html))) {
    if (/\bsrc\s*=/.test(match[1])) continue;
    hashes.push(`'sha256-${crypto.createHash('sha256').update(match[2], 'utf8').digest('base64')}'`);
  }
  return [
    "default-src 'none'",
    `script-src 'self' ${hashes.join(' ')} https://cdn.jsdelivr.net`,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    'font-src https://fonts.gstatic.com',
    "img-src 'self' data: blob:",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
  ].join('; ');
}

function loadPage(indexPath) {
  const stat = fs.statSync(indexPath);
  const source = fs.readFileSync(indexPath);
  const html = source.toString('utf8');
  return {
    mtimeMs: stat.mtimeMs,
    raw: source,
    gzip: zlib.gzipSync(source),
    br: zlib.brotliCompressSync(source),
    etag: `W/"${crypto.createHash('sha1').update(source).digest('hex')}"`,
    csp: buildCsp(html),
  };
}

export function createApp(config, deps = {}) {
  const log = deps.log ?? defaultLog;
  const now = deps.now ?? Date.now;
  const system = deps.system ?? loadSystemPrompt(config.promptPath);
  const claude = deps.claude ?? createClaude(config, { system });
  const auth = createAuth(config, now);
  const windows = new SlidingWindows();
  const gate = new Gate({ perUser: config.perUserConcurrent, total: config.totalConcurrent });
  const budget = new Budget({
    limitUsd: config.dailyBudgetUsd,
    file: config.dataDir ? path.join(config.dataDir, 'budget.json') : null,
    log,
  });
  const usageFile = config.dataDir ? path.join(config.dataDir, 'usage.jsonl') : null;
  if (usageFile) { try { fs.mkdirSync(config.dataDir, { recursive: true }); } catch { /* reported when saving */ } }

  let page = loadPage(config.indexPath);   // fails at startup if index.html is missing
  const getPage = () => {
    try {
      if (fs.statSync(config.indexPath).mtimeMs !== page.mtimeMs) page = loadPage(config.indexPath);
    } catch { /* keep serving the last good copy */ }
    return page;
  };

  /* ---------- small helpers ---------- */
  function baseHeaders(req, res) {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    if (isSecure(req, config.trustProxyHops)) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  }

  function sendJson(res, status, body, extraHeaders = {}) {
    const data = JSON.stringify(body);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(data),
      'Cache-Control': 'no-store',
      ...extraHeaders,
    });
    res.end(data);
  }
  const fail = (res, status, code, message, extra = {}) =>
    sendJson(res, status, { error: { code, message, ...extra } }, extra.retryAfterSec ? { 'Retry-After': String(extra.retryAfterSec) } : {});

  function readJson(req, limit = MAX_BODY) {
    return new Promise((resolve, reject) => {
      const type = String(req.headers['content-type'] ?? '').toLowerCase();
      if (!type.startsWith('application/json')) return reject(new HttpError(415, 'unsupported_type', 'This request must be JSON.'));
      if (Number(req.headers['content-length']) > limit) return reject(new HttpError(413, 'too_large', 'That request is too large.'));
      const chunks = [];
      let size = 0;
      let rejected = false;
      req.on('data', chunk => {
        if (rejected) return;
        size += chunk.length;
        if (size > limit) { rejected = true; reject(new HttpError(413, 'too_large', 'That request is too large.')); return; }
        chunks.push(chunk);
      });
      req.on('end', () => {
        if (rejected) return;
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
        catch { reject(new HttpError(400, 'bad_json', "That request wasn't valid JSON.")); }
      });
      req.on('error', err => { if (!rejected) reject(err); });
    });
  }

  function costOf(usage, outChars, message) {
    const inputTokens = usage?.input_tokens ?? Math.ceil((system.length + message.length) / 3);
    // A request cut short reports little usage, so fall back to the text received so far.
    const outputTokens = Math.max(usage?.output_tokens ?? 0, Math.ceil((outChars ?? 0) / 3));
    return (inputTokens * config.price.inPerMTok + outputTokens * config.price.outPerMTok) / 1e6;
  }

  function recordUsage(entry) {
    log('usage', entry);
    if (usageFile) fs.appendFile(usageFile, JSON.stringify({ ts: new Date(now()).toISOString(), event: 'usage', ...entry }) + '\n', () => {});
  }

  /* ---------- routes ---------- */
  function serveIndex(req, res) {
    const p = getPage();
    const headers = {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-cache',
      'Content-Security-Policy': p.csp,
      ETag: p.etag,
      Vary: 'Accept-Encoding',
    };
    if (req.headers['if-none-match'] === p.etag) { res.writeHead(304, headers); return res.end(); }
    const accepts = String(req.headers['accept-encoding'] ?? '');
    let body = p.raw;
    if (/\bbr\b/.test(accepts)) { body = p.br; headers['Content-Encoding'] = 'br'; }
    else if (/\bgzip\b/.test(accepts)) { body = p.gzip; headers['Content-Encoding'] = 'gzip'; }
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  }

  function sessionRoute(req, res) {
    const who = auth.read(req);
    sendJson(res, 200, {
      teamServer: true,
      authenticated: Boolean(who),
      name: who?.name ?? null,
      ...(who ? { limits: { decksPerHour: config.decksPerHour, rewritesPerHour: config.rewritesPerHour } } : {}),
    });
  }

  async function loginRoute(req, res) {
    const ip = clientIp(req, config.trustProxyHops);
    const ipKey = `login:${ip}`;
    const allKey = 'login:all';
    const windowMs = 15 * MINUTE;
    // Two safeguards: too many wrong codes from one address, and too many from anyone at all.
    // The second doesn't depend on knowing visitors' addresses (which some hosts report unreliably).
    // Neither affects people who are already signed in.
    const ipLocked = windows.count(ipKey, windowMs, now()) >= config.loginMaxFails;
    const allLocked = windows.count(allKey, windowMs, now()) >= config.loginMaxFailsTotal;
    if (ipLocked || allLocked) {
      const wait = Math.max(
        ipLocked ? windows.retryAfterSec(ipKey, windowMs, now()) : 0,
        allLocked ? windows.retryAfterSec(allKey, windowMs, now()) : 0,
      );
      return fail(res, 429, 'too_many_attempts', ipLocked
        ? `Too many wrong codes from this connection. Try again in ${humanDuration(wait)}.`
        : `Signing in is paused for a few minutes because of too many wrong codes. Try again in ${humanDuration(wait)}.`,
      { retryAfterSec: wait });
    }
    const body = await readJson(req, 2048);
    const code = typeof body?.code === 'string' ? body.code.slice(0, 200) : '';
    const person = auth.findPerson(code);
    if (!person) {
      windows.add(ipKey, now());
      windows.add(allKey, now());
      log('login_failed', { ip, forwardedFor: String(req.headers['x-forwarded-for'] ?? '').slice(0, 200) || null });
      if (config.failDelayMs) await sleep(config.failDelayMs);
      return fail(res, 401, 'bad_code', "That code didn't work. Check it and try again.");
    }
    log('login', { user: person.name });
    sendJson(res, 200, { ok: true, name: person.name }, { 'Set-Cookie': auth.issue(person, { secure: isSecure(req, config.trustProxyHops) }) });
  }

  function logoutRoute(req, res) {
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': auth.clear({ secure: isSecure(req, config.trustProxyHops) }) });
  }

  async function aiRoute(req, res, kind, user) {
    const spec = kindSpec(kind);
    const body = await readJson(req);
    const message = typeof body?.message === 'string' ? body.message.trim() : '';
    const effort = body?.effort === undefined ? 'medium' : body.effort;
    if (!message) return fail(res, 400, 'bad_request', 'Describe the presentation first.');
    if (message.length > MAX_MESSAGE_CHARS) return fail(res, 400, 'bad_request', 'That description is too long. Shorten it and try again.');
    if (!EFFORTS.has(effort)) return fail(res, 400, 'bad_request', 'Unknown quality setting.');

    const entered = gate.enter(user);
    if (!entered.ok) {
      return fail(res, 429, 'busy', entered.reason === 'user'
        ? 'You already have a request running. Wait for it to finish, or press Stop.'
        : "The AI is busy with other people's presentations right now. Try again in a minute.", { retryAfterSec: 30 });
    }

    const limit = kind === 'deck' ? config.decksPerHour : config.rewritesPerHour;
    const windowKey = `ai:${kind}:${user.toLowerCase()}`;
    const taken = windows.take(windowKey, limit, HOUR, now());
    if (!taken.ok) {
      entered.release();
      const what = kind === 'deck' ? 'presentations' : 'slide rewrites';
      return fail(res, 429, 'rate_limited',
        `You've used all ${limit} ${what} for this hour. You can try again in ${humanDuration(taken.retryAfterSec)}.`,
        { retryAfterSec: taken.retryAfterSec });
    }

    const inputGuess = Math.ceil((system.length + message.length) / 3) + 500;
    const estimateUsd = (inputGuess * config.price.inPerMTok + spec.typicalOutputTokens * config.price.outPerMTok) / 1e6;
    const ticket = budget.reserve(estimateUsd, now());
    if (ticket === null) {
      windows.refund(windowKey);
      entered.release();
      const wait = budget.retryAfterSec(estimateUsd, now());
      return fail(res, 503, 'budget',
        `The team's AI budget for the last 24 hours has been used up. Some frees up in about ${humanDuration(wait)}, or ask whoever set this up to raise the limit.`,
        { retryAfterSec: wait });
    }

    // From here on the response is a stream of JSON lines, so later problems are reported inside it.
    res.writeHead(200, {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders?.();
    res.socket?.setNoDelay?.(true);
    const write = obj => { if (!res.writableEnded && !res.destroyed) res.write(JSON.stringify(obj) + '\n'); };
    write({ t: 'start' });
    const heartbeat = setInterval(() => write({ t: 'ping' }), config.heartbeatMs);   // keeps proxies from closing a quiet connection
    heartbeat.unref?.();

    // If the person presses Stop or closes the page, stop paying for the answer.
    const abort = new AbortController();
    res.on('close', () => { if (!res.writableFinished) abort.abort(); });

    const started = Date.now();
    let outcome = 'ok';
    let usage = null;
    let outChars = 0;
    try {
      const result = await claude.run({ kind, message, effort, signal: abort.signal, onProgress: slides => write({ t: 'progress', slides }) });
      usage = result.usage;
      outChars = result.outChars;
      write({ t: 'result', data: result.data });
    } catch (err) {
      const aiError = err instanceof AiError
        ? err
        : new AiError('internal', 'Something went wrong on the server. Try again, and if it keeps happening tell whoever set this up.', { detail: err?.message, refundable: true });
      outcome = aiError.code;
      usage = aiError.usage ?? null;
      outChars = aiError.outChars ?? 0;
      if (aiError.code !== 'aborted') write({ t: 'error', code: aiError.code, message: aiError.message });
      if (aiError.refundable) windows.refund(windowKey);
      if (aiError.code === 'internal' || aiError.code === 'ai_unavailable') {
        log('ai_error', { user, kind, code: aiError.code, upstreamStatus: aiError.upstreamStatus, detail: aiError.detail });
      }
    } finally {
      clearInterval(heartbeat);
      const usd = costOf(usage, outChars, message);
      budget.settle(ticket, outcome === 'aborted' ? Math.max(usd, 0.01) : usd, now());   // a stopped request's hidden thinking isn't visible, so count at least a cent
      entered.release();
      recordUsage({
        user, kind, model: config.model, outcome,
        inputTokens: usage?.input_tokens ?? null,
        outputTokens: usage?.output_tokens ?? null,
        usd: Number(usd.toFixed(5)),
        ms: Date.now() - started,
      });
      if (!res.writableEnded) res.end();
    }
  }

  /* ---------- dispatcher ---------- */
  const apiRoutes = {
    '/api/session': { GET: sessionRoute },
    '/api/login': { POST: loginRoute },
    '/api/logout': { POST: logoutRoute },
    '/api/generate': { POST: (req, res, user) => aiRoute(req, res, 'deck', user), auth: true },
    '/api/rewrite': { POST: (req, res, user) => aiRoute(req, res, 'slide', user), auth: true },
  };

  async function handle(req, res) {
    baseHeaders(req, res);
    const pathname = String(req.url ?? '/').split('?')[0].split('#')[0];   // exact match only; no URL parsing surprises

    if (pathname === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); return res.end('ok'); }
    if (pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
    if (pathname === '/' || pathname === '/index.html') {
      if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405, { Allow: 'GET, HEAD' }); return res.end(); }
      return serveIndex(req, res);
    }

    const route = apiRoutes[pathname];
    if (!route) {
      return pathname.startsWith('/api/')
        ? fail(res, 404, 'not_found', 'Not found.')
        : (res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }), res.end('Not found'));
    }
    const handler = route[req.method];
    if (!handler) { res.setHeader('Allow', Object.keys(route).filter(k => k !== 'auth').join(', ')); return fail(res, 405, 'method_not_allowed', 'That method is not allowed here.'); }
    if (req.method === 'POST' && !sameOrigin(req)) return fail(res, 403, 'forbidden_origin', 'Requests must come from this site.');

    let user = null;
    if (route.auth) {
      user = auth.read(req)?.name ?? null;
      if (!user) return fail(res, 401, 'unauthorized', 'Please sign in again.');
      res.locals = { user };
    }
    return handler(req, res, user);
  }

  const server = http.createServer(async (req, res) => {
    const startedAt = Date.now();
    res.on('finish', () => {
      if (!config.logRequests || req.url === '/healthz' || req.url === '/favicon.ico') return;
      log('request', { method: req.method, path: req.url.split('?')[0], status: res.statusCode, ms: Date.now() - startedAt, user: res.locals?.user });
    });
    try {
      await handle(req, res);
    } catch (err) {
      if (res.headersSent) { try { res.end(); } catch { /* connection already gone */ } return; }
      if (err instanceof HttpError) return fail(res, err.status, err.code, err.message);
      log('server_error', { path: req.url.split('?')[0], detail: err?.message });
      fail(res, 500, 'internal', 'Something went wrong on the server. Try again.');
    }
  });
  server.headersTimeout = 20 * 1000;
  server.requestTimeout = 60 * 1000;
  server.keepAliveTimeout = 65 * 1000;

  const sweeper = setInterval(() => windows.sweep(HOUR, now()), 10 * MINUTE);
  sweeper.unref();

  function listen(port = config.port, host = config.host) {
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        const { port: actual } = server.address();
        resolve({ port: actual, url: `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${actual}` });
      });
    });
  }

  // Stops accepting new connections and lets running requests finish, then forces them closed after graceMs.
  function close({ graceMs = 10000 } = {}) {
    return new Promise(resolve => {
      clearInterval(sweeper);
      const timer = setTimeout(() => server.closeAllConnections?.(), graceMs);
      timer.unref?.();
      server.close(() => { clearTimeout(timer); resolve(); });
      server.closeIdleConnections?.();
    });
  }

  return { server, listen, close, budget, windows, gate };
}
