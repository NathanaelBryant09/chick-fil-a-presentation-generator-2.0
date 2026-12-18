// Keeps shared source files in one place and embeds a copy in index.html, which has to work as a single
// file with no server:
//   prompts/system.txt     the AI's writing rules, with the brand check's word lists filled in   (SYSTEM-PROMPT)
//   shared/brand-check.js  the brand check                                                         (BRAND-CHECK)
//   shared/starters.js     starter decks for template mode                                         (STARTERS)
// Usage:  node scripts/sync-embeds.js            rewrite the copies inside index.html
//         node scripts/sync-embeds.js --check    exit 1 if a copy is out of date
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fillPromptTemplate } from '../shared/brand-check.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const htmlPath = path.join(root, 'index.html');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');

const toTemplateLiteral = text => '`' + text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${') + '`';

// Turns an ES module that ends in `export { a, b };` into plain code that defines a, b.
export function embedModule(source, label) {
  const exportList = source.match(/^export\s*\{([^}]*)\};?\s*$/m);
  if (!exportList) throw new Error(`${label} must end with an "export { ... };" list.`);
  if (/^import\s/m.test(source)) throw new Error(`${label} can't import anything, because it is embedded as plain code.`);
  const names = exportList[1].split(',').map(s => s.trim()).filter(Boolean);
  const body = source.replace(exportList[0], '').trim();
  return `const ${label}Module = (() => {\n${body}\n\nreturn { ${names.join(', ')} };\n})();\nconst { ${names.join(', ')} } = ${label}Module;`;
}

export function buildBlocks() {
  const system = fillPromptTemplate(read('prompts', 'system.txt').replace(/\n$/, ''));
  return {
    'SYSTEM-PROMPT': { from: 'prompts/system.txt', code: `const SYSTEM = ${toTemplateLiteral(system)};` },
    'BRAND-CHECK': { from: 'shared/brand-check.js', code: embedModule(read('shared', 'brand-check.js'), 'BrandCheck') },
    'STARTERS': { from: 'shared/starters.js', code: embedModule(read('shared', 'starters.js'), 'Starters') },
  };
}

export function syncHtml(html, blocks = buildBlocks()) {
  let out = html;
  for (const [name, { from, code }] of Object.entries(blocks)) {
    const begin = `// ${name}:BEGIN`, end = `// ${name}:END`;
    const a = out.indexOf(begin), b = out.indexOf(end);
    if (a < 0 || b < a) throw new Error(`index.html is missing the ${name}:BEGIN / ${name}:END markers.`);
    out = out.slice(0, a) + `${begin} generated from ${from} by "npm run sync". Edit that file, not this block.\n${code}\n` + out.slice(b);
  }
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const next = syncHtml(html);
  if (process.argv.includes('--check')) {
    if (next !== html) { console.error('index.html has out-of-date copies of shared files. Run: npm run sync'); process.exit(1); }
    console.log('The copies inside index.html are up to date.');
  } else if (next === html) console.log('Already up to date.');
  else { fs.writeFileSync(htmlPath, next); console.log('Updated the copies inside index.html.'); }
}
