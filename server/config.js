// Reads and checks the server's settings (environment variables).
// Anything wrong is reported together, in plain language, before the server starts.
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// US dollars per million tokens. Used only for the spending cap and usage reports;
// Anthropic's own billing is the source of truth.
export const MODELS = {
  'claude-opus-5-5': { inPerMTok: 4, outPerMTok: 20 },
  'claude-sonnet-5-5': { inPerMTok: 2, outPerMTok: 10 },
};
export const DEFAULT_MODEL = 'claude-opus-5-5';

export class ConfigError extends Error {
  constructor(problems) {
    super('The server settings need attention:\n  - ' + problems.join('\n  - '));
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

// Codes are compared ignoring case, spaces and hyphens, so "K7M2-Q9XD-R4TW",
// "k7m2q9xdr4tw" and "k7m2 q9xd r4tw" are all the same code (phones capitalise the first letter).
export const normalizeCode = s => String(s ?? '').toLowerCase().replace(/[\s-]+/g, '');

const NAME_PATTERN = /^[\p{L}\p{N} .'_-]{1,40}$/u;

// Codes that appear in the docs and in .env.example. They are public, so they must never work.
const EXAMPLE_CODES = new Set(['k7m2q9xdr4tw', 'a9zgkrdbpdj5']);
const isExampleCode = normalized => normalized.startsWith('replacewith') || EXAMPLE_CODES.has(normalized);

export function parseAccessCodes(raw, problems) {
  const people = [];
  const names = new Set();
  const codes = new Set();
  const entries = String(raw ?? '').split(/[,\n]+/).map(s => s.trim()).filter(Boolean);
  entries.forEach((entry, i) => {
    const label = `ACCESS_CODES entry ${i + 1}`;
    const at = entry.indexOf(':');
    const name = at > 0 ? entry.slice(0, at).trim() : '';
    const code = at > 0 ? entry.slice(at + 1).trim() : '';
    if (!name || !code) {
      problems.push(`${label} must look like Name:code (for example Maria:k7m2-q9xd-r4tw).`);
      return;
    }
    if (!NAME_PATTERN.test(name)) {
      problems.push(`${label}: the name "${name}" may only use letters, digits, spaces and . ' _ - (up to 40 characters).`);
      return;
    }
    const normalized = normalizeCode(code);
    if (normalized.length < 8) {
      problems.push(`${label} ("${name}") has a code that is too short. Use at least 8 letters or digits; "npm run make-code" makes good ones.`);
      return;
    }
    if (isExampleCode(normalized)) {
      problems.push(`${label} ("${name}") still uses an example code from the documentation. Make a real one with "npm run make-code".`);
      return;
    }
    if (names.has(name.toLowerCase())) {
      problems.push(`${label}: the name "${name}" appears twice.`);
      return;
    }
    if (codes.has(normalized)) {
      problems.push(`${label} ("${name}") uses the same code as another person. Everyone needs a different code.`);
      return;
    }
    names.add(name.toLowerCase());
    codes.add(normalized);
    people.push({ name, normalized });
  });
  if (!people.length) {
    problems.push('ACCESS_CODES is empty. Add at least one person, for example: Maria:k7m2-q9xd-r4tw');
  }
  return people;
}

function readNumber(env, key, fallback, { min, max, integer = false }, problems) {
  const raw = env[key];
  if (raw === undefined || String(raw).trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || (integer && !Number.isInteger(n)) || n < min || n > max) {
    problems.push(`${key} must be ${integer ? 'a whole number' : 'a number'} from ${min} to ${max} (it is "${raw}").`);
    return fallback;
  }
  return n;
}

export function loadConfig(env = process.env, overrides = {}) {
  const problems = [];

  const apiKey = (env.ANTHROPIC_API_KEY ?? '').trim();
  if (!apiKey) {
    problems.push('ANTHROPIC_API_KEY is missing. Create a key in the Anthropic Console and paste it into this setting.');
  }

  const model = (env.MODEL ?? '').trim() || DEFAULT_MODEL;
  if (!MODELS[model]) {
    problems.push(`MODEL "${model}" isn't supported here. Use one of: ${Object.keys(MODELS).join(', ')}.`);
  }
  const price = MODELS[model] ?? MODELS[DEFAULT_MODEL];

  const people = parseAccessCodes(env.ACCESS_CODES, problems);

  // Signs the sign-in cookie. If you don't set one it is derived from the API key,
  // so cookies stay valid across restarts and change automatically if the key is rotated.
  const rawSecret = (env.SESSION_SECRET ?? '').trim();
  let sessionSecret = null;
  let sessionSecretDerived = false;
  if (rawSecret) {
    if (rawSecret.length < 16) problems.push('SESSION_SECRET must be at least 16 characters (or leave it empty).');
    sessionSecret = Buffer.from(rawSecret);
  } else if (apiKey) {
    sessionSecretDerived = true;
    sessionSecret = crypto.createHmac('sha256', apiKey).update('presentation-builder/session-secret/v1').digest();
  }

  let baseURL;
  if ((env.ANTHROPIC_BASE_URL ?? '').trim()) {
    try { baseURL = new URL(env.ANTHROPIC_BASE_URL.trim()).toString().replace(/\/$/, ''); }
    catch { problems.push('ANTHROPIC_BASE_URL is not a valid web address.'); }
  }

  const behindRender = Boolean(env.RENDER);
  const num = (key, fallback, rules) => readNumber(env, key, fallback, rules, problems);

  const config = {
    port: num('PORT', 3000, { min: 0, max: 65535, integer: true }),
    host: (env.HOST ?? '').trim() || '0.0.0.0',
    apiKey,
    baseURL,
    model,
    price: {
      inPerMTok: num('PRICE_IN_PER_MTOK', price.inPerMTok, { min: 0, max: 1000 }),
      outPerMTok: num('PRICE_OUT_PER_MTOK', price.outPerMTok, { min: 0, max: 1000 }),
    },
    maxRetries: num('ANTHROPIC_MAX_RETRIES', 2, { min: 0, max: 5, integer: true }),
    people,
    sessionSecret,
    sessionSecretDerived,
    sessionDays: num('SESSION_DAYS', 14, { min: 1, max: 90, integer: true }),
    // How many load balancers sit in front of this server (Render has one).
    trustProxyHops: num('TRUST_PROXY_HOPS', behindRender ? 1 : 0, { min: 0, max: 5, integer: true }),
    loginMaxFails: num('LOGIN_MAX_FAILS', 10, { min: 1, max: 1000, integer: true }),
    loginMaxFailsTotal: num('LOGIN_MAX_FAILS_TOTAL', 60, { min: 1, max: 100000, integer: true }),
    dailyBudgetUsd: num('DAILY_BUDGET_USD', 10, { min: 0.01, max: 100000 }),
    decksPerHour: num('LIMIT_DECKS_PER_HOUR', 10, { min: 1, max: 1000, integer: true }),
    rewritesPerHour: num('LIMIT_REWRITES_PER_HOUR', 40, { min: 1, max: 5000, integer: true }),
    perUserConcurrent: num('LIMIT_CONCURRENT_PER_USER', 2, { min: 1, max: 20, integer: true }),
    totalConcurrent: num('LIMIT_CONCURRENT_TOTAL', 6, { min: 1, max: 100, integer: true }),
    dataDir: (env.DATA_DIR ?? '').trim() || path.join(ROOT, 'data'),
    indexPath: path.join(ROOT, 'index.html'),
    promptPath: path.join(ROOT, 'prompts', 'system.txt'),
    shutdownGraceMs: num('SHUTDOWN_GRACE_SECONDS', 10, { min: 0, max: 60 }) * 1000,
    heartbeatMs: 10000,
    failDelayMs: 400,
    logRequests: (env.LOG_REQUESTS ?? '1') !== '0',
  };

  if (problems.length) throw new ConfigError(problems);
  return Object.freeze({ ...config, ...overrides });
}
