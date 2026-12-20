// Fastest Bulk IBAN Checksum Validator (Node.js, main.ts)
//
// Plain JavaScript in a .ts file, loaded as CommonJS (no package.json, so
// no ESM syntax detection or loader work at startup). One pass over the
// raw input bytes; no string is built per line.
//
//   * The common case is tried first: a line whose first four bytes are
//     already letter letter digit digit (compact, or the first group of
//     a grouped IBAN) skips the general header phase entirely. An LF in
//     any of those four positions fails every check, so the fast path can
//     never read across a line boundary; anything else falls through to
//     the general phase, which skips spaces before each of the first
//     four characters.
//   * Spaces (0x20) are skipped wherever they appear and a-z is
//     upper-cased by clearing bit 5; no other byte lands in A-Z that way,
//     so punctuation and every byte >= 0x80 of a non-ASCII letter are
//     classified correctly by range alone.
//   * As soon as a line is certainly invalid -- fewer than two leading
//     ASCII letters (answer "XX INVALID"), a non-digit in the check
//     digits, a byte that is not [A-Za-z0-9 ] in the body, or a 35th
//     character -- the rest of the line is skipped with Buffer.indexOf
//     (a native memchr) straight to the LF instead of being scanned.
//   * The mod-97 remainder is accumulated over the characters from the
//     fifth on (the rearranged order); the first four characters are
//     folded in at the end as one six-digit tail. A digit appends one
//     decimal digit, a letter appends its two-digit value 10..35. The
//     accumulator is reduced mod 97 only once it passes 1e12, so most
//     lines need no division until the final check, and acc*100+35
//     stays below 1.01e14, far inside a double's exact-integer range.
//   * Answers are written as bytes into one preallocated buffer
//     (allocUnsafe: every byte up to the write cursor is overwritten,
//     and only that prefix is written out), grown by doubling only if
//     a test of mostly empty lines needs more room than the input.
//   * --no-opt: each run is a single cold pass over ~100k lines, so the
//     optimizing compiler's background threads would burn more CPU
//     compiling this loop than the loop itself spends running in the
//     baseline compiler. Measured locally, disabling it is the single
//     biggest saving; the code is shaped to run well unoptimized.

const { readdirSync, readFileSync, writeFileSync } = require('node:fs');
require('node:v8').setFlagsFromString('--no-opt');

const inDir = process.env.MAKEFUN_INPUT_DIR || '/input';
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = readdirSync(inDir)[0];
let buf = readFileSync(inDir + '/' + name);
// The brief guarantees an LF at the end of every line, the last included.
// If a stray input lacks it, append one so the loops can rely on an LF
// sentinel instead of bounds checks (empty input stays empty).
if (buf.length > 0 && buf[buf.length - 1] !== 10) {
  buf = Buffer.concat([buf, Buffer.from([10])]);
}
const len = buf.length;

let cap = len + 1024;
if (cap < 65536) cap = 65536;
let out = Buffer.allocUnsafe(cap);
let o = 0;
let i = 0;

function writeInv(c0, c1) {
  out[o] = c0; out[o + 1] = c1; out[o + 2] = 32;
  out[o + 3] = 73; out[o + 4] = 78; out[o + 5] = 86; out[o + 6] = 65;
  out[o + 7] = 76; out[o + 8] = 73; out[o + 9] = 68; out[o + 10] = 10;
  o += 11;
}

while (i < len) {
  if (o + 11 > cap) {
    const grown = Buffer.allocUnsafe(cap * 2);
    out.copy(grown, 0, 0, o);
    out = grown;
    cap *= 2;
  }

  let c0 = 0, c1 = 0, d0 = 0, d1 = 0;
  const u0 = buf[i] & ~32, u1 = buf[i + 1] & ~32;
  const b2 = buf[i + 2], b3 = buf[i + 3];
  if (u0 >= 65 && u0 <= 90 && u1 >= 65 && u1 <= 90 &&
      b2 >= 48 && b2 <= 57 && b3 >= 48 && b3 <= 57) {
    c0 = u0; c1 = u1; d0 = b2 - 48; d1 = b3 - 48;
    i += 4;
  } else {
    // General header: spaces may precede each of the first four
    // characters, and the line may end or go wrong at any of them.
    let b = buf[i];
    while (b === 32) b = buf[++i];
    if (b === 10) { i++; writeInv(88, 88); continue; } // empty / spaces only
    let u = b & ~32;
    if (u < 65 || u > 90) { writeInv(88, 88); i = buf.indexOf(10, i) + 1; continue; }
    c0 = u; i++;

    b = buf[i];
    while (b === 32) b = buf[++i];
    if (b === 10) { i++; writeInv(88, 88); continue; } // one letter alone
    u = b & ~32;
    if (u < 65 || u > 90) { writeInv(88, 88); i = buf.indexOf(10, i) + 1; continue; }
    c1 = u; i++;

    b = buf[i];
    while (b === 32) b = buf[++i];
    if (b === 10) { i++; writeInv(c0, c1); continue; } // two letters alone
    if (b < 48 || b > 57) { writeInv(c0, c1); i = buf.indexOf(10, i) + 1; continue; }
    d0 = b - 48; i++;

    b = buf[i];
    while (b === 32) b = buf[++i];
    if (b === 10) { i++; writeInv(c0, c1); continue; } // CC + one digit
    if (b < 48 || b > 57) { writeInv(c0, c1); i = buf.indexOf(10, i) + 1; continue; }
    d1 = b - 48; i++;
  }

  // Body: [A-Za-z0-9] and spaces until the LF. n is the stripped length;
  // a 35th character settles the line as invalid at once.
  let n = 4, acc = 0, bad = false;
  for (;;) {
    const b = buf[i++];
    if (b >= 48 && b <= 57) {
      if (++n > 34) { bad = true; break; }
      acc = acc * 10 + (b - 48);
      if (acc > 1e12) acc %= 97;
    } else if (b === 10) {
      break;
    } else if (b === 32) {
      continue;
    } else {
      const u = b & ~32;
      if (u >= 65 && u <= 90) {
        if (++n > 34) { bad = true; break; }
        acc = acc * 100 + (u - 55); // A=10 .. Z=35
        if (acc > 1e12) acc %= 97;
      } else {
        bad = true;
        break;
      }
    }
  }
  if (bad) {
    writeInv(c0, c1);
    i = buf.indexOf(10, i - 1) + 1;
    continue;
  }

  // Fold in the moved first four characters: the two country letters as
  // two-digit values followed by the check digits form a six-digit tail,
  // and 10^6 mod 97 = 27, so the whole number is 1 mod 97 exactly when
  // (acc mod 97) * 27 + tail is.
  const tail = ((c0 - 55) * 100 + (c1 - 55)) * 100 + d0 * 10 + d1;
  if (n >= 15 && ((acc % 97) * 27 + tail) % 97 === 1) {
    out[o] = c0; out[o + 1] = c1; out[o + 2] = 32;
    out[o + 3] = 86; out[o + 4] = 65; out[o + 5] = 76;
    out[o + 6] = 73; out[o + 7] = 68; out[o + 8] = 10;
    o += 9;
  } else {
    writeInv(c0, c1);
  }
}

const outName = name.endsWith('.in') ? name.slice(0, -3) + '.out' : name + '.out';
writeFileSync(outDir + '/' + outName, out.subarray(0, o));
process.exit(0);
