// Shows who used the AI and what it cost (an estimate; Anthropic's Console has the exact bill).
//   npm run usage                          reads data/usage.jsonl
//   npm run usage -- path/to/logfile       reads another file, such as logs you saved from your host
//   npm run usage -- --days 7              only the last 7 days
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function summarize(text, { days = null, now = Date.now() } = {}) {
  const cutoff = days ? now - days * 86400 * 1000 : -Infinity;
  const people = new Map();
  for (const line of text.split('\n')) {
    const start = line.indexOf('{');
    if (start < 0) continue;
    let entry;
    try { entry = JSON.parse(line.slice(start)); } catch { continue; }
    if (entry?.event !== 'usage' || !entry.user) continue;
    if (Date.parse(entry.ts) < cutoff) continue;
    const row = people.get(entry.user) ?? { user: entry.user, decks: 0, rewrites: 0, problems: 0, inputTokens: 0, outputTokens: 0, usd: 0 };
    if (entry.kind === 'deck') row.decks++; else row.rewrites++;
    if (entry.outcome !== 'ok') row.problems++;
    row.inputTokens += entry.inputTokens ?? 0;
    row.outputTokens += entry.outputTokens ?? 0;
    row.usd += entry.usd ?? 0;
    people.set(entry.user, row);
  }
  return [...people.values()].sort((a, b) => b.usd - a.usd);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const daysAt = args.indexOf('--days');
  const days = daysAt >= 0 ? Number(args[daysAt + 1]) : null;
  const daysValueAt = daysAt >= 0 ? daysAt + 1 : -1;
  const file = args.find((a, i) => !a.startsWith('--') && i !== daysValueAt) ?? path.join(root, 'data', 'usage.jsonl');
  let text;
  try { text = fs.readFileSync(file, 'utf8'); }
  catch { console.error(`Couldn't read ${file}. Pass the path to a usage file or saved logs.`); process.exit(1); }
  const rows = summarize(text, { days });
  if (!rows.length) { console.log('No usage found.'); process.exit(0); }
  const money = n => '$' + n.toFixed(2);
  console.log(`${days ? `Last ${days} days` : 'All time'} (estimated cost)\n`);
  console.log('Person'.padEnd(18) + 'Decks'.padStart(7) + 'Rewrites'.padStart(10) + 'Stopped/failed'.padStart(16) + 'Tokens in/out'.padStart(20) + 'Cost'.padStart(10));
  for (const r of rows) {
    console.log(r.user.slice(0, 17).padEnd(18) + String(r.decks).padStart(7) + String(r.rewrites).padStart(10) + String(r.problems).padStart(16)
      + `${r.inputTokens}/${r.outputTokens}`.padStart(20) + money(r.usd).padStart(10));
  }
  console.log('\nTotal'.padEnd(19) + ' '.repeat(7 + 10 + 16 + 20 - 1) + money(rows.reduce((s, r) => s + r.usd, 0)).padStart(11));
}
