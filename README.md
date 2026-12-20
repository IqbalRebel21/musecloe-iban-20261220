# Fastest Bulk IBAN Checksum Validator in Node

[![make.fun bounty](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![rank](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/IqbalRebel21/musecloe-iban-20261220/rank.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)
[![reward](https://make.fun/badge/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9/IqbalRebel21/musecloe-iban-20261220/reward.svg)](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9)

Entry for the make.fun bounty
[Fastest Bulk IBAN Checksum Validator in Node](https://make.fun/bounty/u-bryanphan-fastest-bulk-iban-checksum-validator-in-689658c9):
read the one file in `/input` (or `$MAKEFUN_INPUT_DIR`), answer one line
per input line in `/output` (or `$MAKEFUN_OUTPUT_DIR`) — `CC VALID`,
`CC INVALID`, or `XX INVALID` when the first two non-space characters are
not both ASCII letters. A line is valid when, with spaces removed and
lower case upper-cased, it is 15–34 characters, matches
`^[A-Z]{2}\d{2}[A-Z0-9]+$`, and the rearranged number (first four
characters moved to the end, letters as 10–35) is 1 mod 97.

## How it is fast

`main.ts` is plain JavaScript loaded as CommonJS, so startup does no ESM
syntax detection. It makes one pass over the raw input bytes and never
builds a string per line:

- A fast header path handles lines whose first four bytes are already
  letter-letter-digit-digit (compact IBANs and the first group of grouped
  ones); anything else falls through to a general phase that skips spaces
  before each of the first four characters.
- The moment a line is certainly invalid (fewer than two leading letters,
  a letter in the check digits, punctuation or a non-ASCII byte in the
  body, or a 35th character), the rest of the line is skipped with
  `Buffer.indexOf` — a native memchr — straight to the newline.
- The mod-97 remainder accumulates over the body characters in rearranged
  order and is reduced only once it passes 1e12 (still far inside a
  double's exact-integer range), so most lines need no division until the
  final check, where the first four characters fold in as one six-digit
  tail (`10^6 mod 97 = 27`).
- Answers are written as bytes into one preallocated buffer and written
  out with a single `writeFileSync`.
- Each run is one cold pass over ~100k lines, so `--no-opt` is set via
  `node:v8`: the optimizing compiler's background threads would burn more
  CPU compiling the loop than the loop spends running in the baseline
  compiler. Locally this was the single biggest saving, ahead of the
  CommonJS load and the fast header; table-driven and string-based
  variants were measured and were slower cold.

## Tests

`node test.mjs [fuzzCount]` compares the entry against a slow, literal
reference implementation of the brief (string functions + BigInt mod 97)
on hand-picked edges (lengths 14/15/34/35, check digits 00/01/99, `XX`
country, empty and spaces-only lines, punctuation and non-ASCII letters
first/second/inside, case and spacing layouts) and on seeded fuzz lines
of every kind: valid IBANs, one-error mutations, checksum-passing wrong
lengths, forced check digits, junk, and random strings. The public
examples from the bounty kit (brief, edges, and the ~95k-line practice
test) reproduce byte-identically.

## License

MIT — see [LICENSE](LICENSE).
