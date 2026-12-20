// Correctness tests for main.ts: a slow, literal reference implementation
// of the brief (string functions + BigInt mod 97) is compared against the
// entry on hand-picked edges and on seeded fuzz lines of every kind the
// brief allows. Run: node test.mjs [fuzzCount]
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

// Literal reference: strip spaces, upper-case, pattern, BigInt mod 97.
function reference(line) {
  const s = line.replaceAll(' ', '').toUpperCase();
  if (!/^[A-Z]{2}/.test(s)) return 'XX INVALID';
  const cc = s.slice(0, 2);
  if (s.length < 15 || s.length > 34 || !/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(s)) {
    return cc + ' INVALID';
  }
  const rearranged = s.slice(4) + s.slice(0, 4);
  let digits = '';
  for (const ch of rearranged) {
    digits += ch >= 'A' && ch <= 'Z' ? String(ch.charCodeAt(0) - 55) : ch;
  }
  return cc + (BigInt(digits) % 97n === 1n ? ' VALID' : ' INVALID');
}

function runEntry(lines) {
  const dir = mkdtempSync(join(tmpdir(), 'iban-test-'));
  const inDir = join(dir, 'in');
  const outDir = join(dir, 'out');
  mkdirSync(inDir);
  mkdirSync(outDir);
  writeFileSync(join(inDir, 'case.in'), lines.length ? lines.join('\n') + '\n' : '');
  execFileSync(process.execPath, [join(here, 'main.ts')], {
    env: { ...process.env, MAKEFUN_INPUT_DIR: inDir, MAKEFUN_OUTPUT_DIR: outDir },
  });
  const text = readFileSync(join(outDir, 'case.out'), 'utf8');
  return text === '' ? [] : text.replace(/\n$/, '').split('\n');
}

function check(lines, label) {
  const want = lines.map(reference);
  const got = runEntry(lines);
  if (got.length !== want.length) {
    throw new Error(`${label}: got ${got.length} answers, want ${want.length}`);
  }
  for (let k = 0; k < lines.length; k++) {
    if (got[k] !== want[k]) {
      throw new Error(`${label} line ${k}: input ${JSON.stringify(lines[k])} got ${got[k]} want ${want[k]}`);
    }
  }
  console.log(`${label}: ${lines.length} lines OK`);
  return want;
}

// Hand-picked edges: brief example, lengths 14/15/34/35, check digits
// 00/01/99, XX country, empty/spaces, punctuation at every position,
// non-ASCII first/second/inside, case and spacing layouts.
const edges = [
  'GB82 WEST 1234 5698 7654 32', 'DE89 3704 0044 0532 0130 01', '12345',
  'gb82west12345698765432', '  Gb82  wEsT 1234 5698 7654 32  ',
  'GB82WEST12345698765433', 'DE89 3704 0044 0532 0130 00',
  'NO71Q1223811277', 'PL228327O90T70N1Z5C468B5YQ3484B8X4',
  'AZ17206969X829', 'AL273010411261D26162815820287B11031',
  'BX679992518568711090', 'VA005729125735O2340',
  'RS01W904999B58R535IJ490L756', 'IL9997128536H0L0OD3097218XA133605',
  'XX831234567890123456', '', '   ', '1GB82WEST12345698765432', 'G1',
  'ÉB363604407884533003', 'GÉ82540050944221304033634906526',
  'GI811427MÜ393U9019L7W', 'GB8A WEST 1234 5698 7654 32',
  'GB82-WEST-1234-5698-7654-32', 'A', 'AB', '-GB82WEST12345698765432',
  'G-B82WEST12345698765432', 'G[B82WEST12345698765432',
  '`GB82WEST12345698765432', 'g{b82west12345698765432',
  'GB82WEST1234569876543@', 'GB', 'GB8', 'GB82', 'GB82W', '  G  B  8  2  ',
  'ZZ99' + 'A'.repeat(30), 'ZZ99' + 'A'.repeat(31),
  'AA00' + '0'.repeat(11), 'AA00' + '0'.repeat(10),
  'ΩΩ1234567890123', 'αβ1234567890123', 'GB82WEST1234569876543é',
  'GB82WEST12345698765432 ', ' GB82WEST12345698765432',
];
check(edges, 'edges');
check([], 'empty file');
check([''], 'one empty line');
check(['', '', ' '], 'empty lines only');

// Seeded fuzz over every line kind: valid IBANs built with correct check
// digits, one-error mutations, checksum-passing wrong lengths, junk,
// punctuation and non-ASCII insertions, random spacing and case.
let seed = 20261220;
function rnd() { // mulberry32
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const ri = (n) => Math.floor(rnd() * n);
const pick = (a) => a[ri(a.length)];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const ALNUM = LETTERS + '0123456789';

function withCheckDigits(cc, body) {
  // check = 98 - mod97(body + cc + '00'), the standard construction
  const s = body + cc + '00';
  let digits = '';
  for (const ch of s) digits += ch >= 'A' ? String(ch.charCodeAt(0) - 55) : ch;
  const check = 98 - Number(BigInt(digits) % 97n);
  return cc + String(check).padStart(2, '0') + body;
}
function decorate(s) {
  let out = '';
  for (const ch of s) {
    if (rnd() < 0.18) out += ' '.repeat(1 + ri(2));
    out += rnd() < 0.3 ? ch.toLowerCase() : ch;
  }
  if (rnd() < 0.2) out = ' ' + out;
  if (rnd() < 0.2) out += '  ';
  return out;
}
function fuzzLine() {
  const kind = ri(10);
  const cc = pick(LETTERS) + pick(LETTERS);
  const bodyLen = 11 + ri(20); // total 15..34
  let body = '';
  for (let k = 0; k < bodyLen; k++) body += pick(rnd() < 0.45 ? LETTERS : ALNUM);
  const valid = withCheckDigits(cc, body);
  switch (kind) {
    case 0: case 1: case 2:
      return decorate(valid);
    case 3: { // one error: change, swap, or break the check digits
      const a = [...valid];
      const at = ri(a.length);
      if (rnd() < 0.5) a[at] = pick(ALNUM);
      else if (at + 1 < a.length) [a[at], a[at + 1]] = [a[at + 1], a[at]];
      return decorate(a.join(''));
    }
    case 4: { // checksum-passing but too short / too long (13..16, 33..36, 70)
      const total = pick([13, 14, 15, 16, 33, 34, 35, 36, 50, 70]);
      let b = '';
      for (let k = 0; k < total - 4; k++) b += pick(ALNUM);
      return decorate(withCheckDigits(cc, b));
    }
    case 5: { // forced check digits, valid only by luck
      const cd = pick(['00', '01', '02', '97', '98', '99']);
      return decorate(cc + cd + body);
    }
    case 6: { // punctuation or non-ASCII somewhere
      const a = [...valid];
      a[ri(a.length)] = pick(['-', '[', '{', '`', '@', 'É', 'ü', 'Ω', 'ж', '/', ':']);
      return decorate(a.join(''));
    }
    case 7: // fewer than two leading letters / junk
      return pick(['', ' ', '    ', '1', 'A', '1A', 'A1', '-AB12', 'ÉÉ12',
        String(ri(1e9)), pick(LETTERS), ' ' + ri(100), '@@', ' a ']);
    case 8: { // random alnum string, random length 0..40
      let s = '';
      const n = ri(41);
      for (let k = 0; k < n; k++) s += pick(ALNUM + 'abz09');
      return decorate(s);
    }
    default: { // letter in the check digits
      const a = [...valid];
      a[2 + ri(2)] = pick(LETTERS);
      return decorate(a.join(''));
    }
  }
}
const fuzzCount = Number(process.argv[2] || 60000);
const fuzz = [];
for (let k = 0; k < fuzzCount; k++) fuzz.push(fuzzLine());
const want = check(fuzz, 'fuzz');
const tally = {};
for (const w of want) tally[w.endsWith('VALID') && !w.endsWith('INVALID') ? 'VALID' : w.startsWith('XX') ? 'XX INVALID' : 'CC INVALID'] =
  (tally[w.endsWith('VALID') && !w.endsWith('INVALID') ? 'VALID' : w.startsWith('XX') ? 'XX INVALID' : 'CC INVALID'] || 0) + 1;
console.log('fuzz answer mix:', tally);
console.log('ALL TESTS PASSED');
