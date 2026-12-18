// Makes access codes for your team.
//   npm run make-code                    3 random codes
//   npm run make-code -- 5               5 random codes
//   npm run make-code -- Maria Jordan    a code for each name, plus the line to paste into ACCESS_CODES
// Codes use 12 letters and digits (about 59 bits), skipping look-alikes such as 0/o and 1/l.
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function makeCode() {
  const chars = Array.from({ length: 12 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]);
  return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8)].map(group => group.join('')).join('-');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length === 1 && /^\d+$/.test(args[0])) {
    for (let i = 0; i < Math.min(Number(args[0]), 100); i++) console.log(makeCode());
  } else if (args.length) {
    const pairs = args.map(name => [name, makeCode()]);
    const width = Math.max(...pairs.map(([name]) => name.length));
    for (const [name, code] of pairs) console.log(`${name.padEnd(width)}  ${code}`);
    console.log('\nPaste this into the ACCESS_CODES setting:\n');
    console.log(pairs.map(([name, code]) => `${name}:${code}`).join(','));
  } else {
    for (let i = 0; i < 3; i++) console.log(makeCode());
  }
}
