// Starts the team server.  Usage: npm start   (settings come from environment variables or a .env file)
import path from 'node:path';
import { ROOT, loadConfig, ConfigError } from './config.js';
import { createApp, defaultLog } from './app.js';

// A .env file is optional and never overrides settings that already exist in the environment.
// (NO_ENV_FILE=1 skips it; the tests use that so a developer's real .env can't leak into them.)
if (!process.env.NO_ENV_FILE) {
  try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* no .env file: use the real environment */ }
}

let config;
try {
  config = loadConfig(process.env);
} catch (err) {
  if (err instanceof ConfigError) {
    console.error('\n' + err.message + '\n\nSee docs/deploy.md and .env.example.\n');
    process.exit(1);
  }
  throw err;
}

const app = createApp(config);
const { port } = await app.listen();

defaultLog('started', {
  url: `http://localhost:${port}`,
  model: config.model,
  people: config.people.map(p => p.name),
  dailyBudgetUsd: config.dailyBudgetUsd,
  limits: { decksPerHour: config.decksPerHour, rewritesPerHour: config.rewritesPerHour },
  trustProxyHops: config.trustProxyHops,
  sessionSecret: config.sessionSecretDerived ? 'derived from the API key' : 'from SESSION_SECRET',
  dataDir: config.dataDir,
});
if (config.sessionSecretDerived) {
  defaultLog('notice', { message: 'SESSION_SECRET is not set, so sign-in cookies are signed with a key derived from ANTHROPIC_API_KEY. Setting SESSION_SECRET is recommended.' });
}

let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  defaultLog('stopping', { signal });
  await app.close({ graceMs: config.shutdownGraceMs });
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', err => defaultLog('unhandled_rejection', { detail: String(err?.message ?? err) }));
process.on('uncaughtException', err => { defaultLog('uncaught_exception', { detail: String(err?.message ?? err) }); process.exit(1); });
