#!/usr/bin/env node
/* ✦ Designed & Built by YuEn © 2025–2026 ✦ */
'use strict';

const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.join(__dirname, '..');
const BEGIN = '/* ═══════════ CECP-CHORAL-LAYOUT v1 BEGIN ═══════════';
const END = '/* ═══════════ CECP-CHORAL-LAYOUT v1 END ═══════════ */';

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function extractBlock(src, label) {
  const a = src.indexOf(BEGIN);
  const b = src.indexOf(END, a + 1);
  if (a < 0 || b < 0) throw new Error('Missing CECP-CHORAL-LAYOUT block markers in ' + label);
  return src.slice(a, b + END.length);
}

const auth = read('shared/choral-layout.js').trimEnd();

// 1. Forbidden-character check (musictool template string safety)
assert(!auth.includes('\\'), 'shared/choral-layout.js must NOT contain backslashes');
assert(!auth.includes('`'), 'shared/choral-layout.js must NOT contain backticks');
assert(!auth.includes('${'), 'shared/choral-layout.js must NOT contain template interpolations');
console.log('✅ C1 Zero-backslash/backtick/${} rule passed');

// 2. Byte-for-byte sync check across all hosts
const hosts = [
  'musiclib-react-migration/public/musiclib.js',
  'youth-engine.js',
  'musictool/musictool.js',
  'musiclib-react-migration/public/musictool/youth-engine.js',
  'musiclib-react-migration/public/musictool/musictool.js'
];
for (const h of hosts) {
  const blk = extractBlock(read(h), h);
  assert.strictEqual(blk, auth, 'Block drift in ' + h);
}
assert.strictEqual(
  read('youth-engine.js'),
  read('musiclib-react-migration/public/musictool/youth-engine.js'),
  'youth-engine.js out of sync with public/musictool/youth-engine.js'
);
assert.strictEqual(
  read('musictool/musictool.js'),
  read('musiclib-react-migration/public/musictool/musictool.js'),
  'musictool/musictool.js out of sync with public/musictool/musictool.js'
);
console.log('✅ C2 Byte-for-byte host sync passed (' + hosts.length + ' copies)');

// 3. Unit tests on shared/choral-layout.js
const C = require(path.join(ROOT, 'shared/choral-layout.js'));
const SA = require(path.join(ROOT, 'shared/strict-align.js'));
const song = JSON.parse(read('.agents/skills/chart-maker/references/examples/maliyahshengying.json'));
const lines = song.sections[0].lines;

assert.strictEqual(C.choralIsMultiPartLine(lines[0]), false);
assert.strictEqual(C.choralIsMultiPartLine(lines[1]), false);
assert.strictEqual(C.choralIsMultiPartLine(lines[2]), true);
assert.strictEqual(C.choralIsMultiPartLine(lines[3]), true);
assert.strictEqual(C.choralIsMultiPartLine(lines[4]), true);
assert.strictEqual(C.choralIsMultiPartLine(lines[5]), true);

// Line 3 (Bars 9-12): S/A (4 beats per bar) vs T/B (6 slots in bar 9, 6/2 in bar 11)
const l3Parsed = lines[2].parts.map(p => C.choralParsePartMeasures(p, SA));
const l3Grid = C.choralComputeMeasureGrid(l3Parsed);
assert.strictEqual(l3Grid.ok, true, 'Line 3 grid should have ok=true');
assert.strictEqual(l3Grid.measureCount, 4);
const bar9Offsets = l3Grid.columns.filter(c => c.measureIdx === 0 && c.kind === 'slot').map(c => c.offset);
assert.deepStrictEqual(bar9Offsets, [0, 240, 360, 480, 600, 720], 'Bar 9 beat-offset union');
assert.strictEqual(l3Parsed[1].measures[2].items[3].tok, '6/2');
assert.strictEqual(l3Parsed[1].measures[2].items[3].ticks, 240);

// Line 4 (Bars 13-16): T cross-bar tie + B lyric
const l4Parsed = lines[3].parts.map(p => C.choralParsePartMeasures(p, SA));
const l4Grid = C.choralComputeMeasureGrid(l4Parsed);
assert.strictEqual(l4Grid.ok, true);
assert.strictEqual(l4Parsed[1].tieGroups.length, 1, 'T line 4 has 1 cross-bar tie');
assert.deepStrictEqual(l4Parsed[1].tieGroups[0], { s: 3, e: 4, tie: 1 });
assert.strictEqual(l4Parsed[1].slurGroups.length, 2, 'T line 4 has 2 phrase slurs');

// Line 5 (Bars 17-20) and Line 6 (Bars 21-24)
const l5Grid = C.choralComputeMeasureGrid(lines[4].parts.map(p => C.choralParsePartMeasures(p, SA)));
const l6Parsed = lines[5].parts.map(p => C.choralParsePartMeasures(p, SA));
const l6Grid = C.choralComputeMeasureGrid(l6Parsed);
assert.strictEqual(l5Grid.ok, true);
assert.strictEqual(l6Grid.ok, true);
assert.strictEqual(l6Parsed[0].measures[3].closeBar, '||/');

// Lyric helpers
const primaryL3 = C.choralPrimaryLyricSegs(lines[2]);
assert.strictEqual(primaryL3.length, 1);
assert.ok(primaryL3[0].lyric.includes('音乐飘飘'));
const primaryL6 = C.choralPrimaryLyricSegs(lines[5]);
assert.ok(primaryL6[0].lyric.includes('人类从此得永生'));

// Mismatch detection
const badGrid = C.choralComputeMeasureGrid([
  C.choralParsePartMeasures({ part: 'S', n: '1 2 3 4 |' }, SA),
  C.choralParsePartMeasures({ part: 'B', n: '1 2 3 |' }, SA)
]);
assert.strictEqual(badGrid.ok, false);
assert.strictEqual(badGrid.mismatches.length, 1);

// Piano track visibility rules in vocal jianpu
const vocalPlusPiano = {
  b: true,
  parts: [
    { part: 'S/A', group: 'choir', n: '1 2 3 4 |', lyric: '一二三四' },
    { part: 'RH', group: 'piano', n: '3/1 4/2 5/3 1/5 |' },
    { part: 'LH', group: 'piano', n: '1, 5, 1, 5, |' }
  ]
};
assert.deepStrictEqual(C.choralVisibleParts(vocalPlusPiano).map(p => p.part), ['S/A'], 'Vocal+piano hides piano in jianpu');
const pianoOnly = {
  b: true,
  parts: [
    { part: 'RH', group: 'piano', n: '3 4 5 1 |' },
    { part: 'LH', group: 'piano', n: '1, 5, 1, 5, |' }
  ]
};
assert.deepStrictEqual(C.choralVisibleParts(pianoOnly).map(p => p.part), ['RH', 'LH'], 'Piano-only interlude remains visible');
console.log('✅ C3 Beat-grid & multi-part parsing unit tests passed');
