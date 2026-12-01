#!/usr/bin/env node
/* ✦ Designed & Built by YuEn © 2025–2026 ✦ */

/* tools/staff-export-musicxml.js — 把曲库导出成 MusicXML
 *
 *   node tools/staff-export-musicxml.js                 # 全部 → docs/musicxml/
 *   node tools/staff-export-musicxml.js lianmindeai     # 只导一首
 *   node tools/staff-export-musicxml.js --out /tmp/x    # 指定输出目录
 *
 * 产出可直接用 MuseScore / Sibelius / Finale 打开。
 * 只读 songs/，不改任何歌曲文件。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const IR = require('../shared/jp-ir.js');
const MX = require('../shared/ir-to-musicxml.js');

const ROOT = path.join(__dirname, '..');
const SONGS = path.join(ROOT, 'songs');
const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const OUT = outIdx >= 0 ? path.resolve(args[outIdx + 1]) : path.join(ROOT, 'docs', 'musicxml');
const only = args.filter((a, i) => !a.startsWith('--') && i !== outIdx + 1);

fs.mkdirSync(OUT, { recursive: true });

let files = fs.readdirSync(SONGS).filter(f => f.endsWith('.json')).sort();
if (only.length) files = files.filter(f => only.some(o => f.startsWith(o)));
if (!files.length) { console.error('没有匹配的歌曲'); process.exit(1); }

let ok = 0, failed = [], totalBytes = 0, warned = 0;
for (const f of files) {
  const id = f.replace(/\.json$/, '');
  try {
    const song = JSON.parse(fs.readFileSync(path.join(SONGS, f), 'utf8'));
    const ir = IR.songToIR(song);
    const xml = MX.irToMusicXml(ir);
    const dst = path.join(OUT, id + '.musicxml');
    fs.writeFileSync(dst, xml, 'utf8');
    totalBytes += Buffer.byteLength(xml);
    if (ir.warnings.length) warned++;
    ok++;
  } catch (e) { failed.push(id + ' :: ' + e.message); }
}

console.log('');
console.log('  MusicXML 导出');
console.log('  ' + '─'.repeat(48));
console.log('  成功      ' + ok + ' / ' + files.length);
console.log('  输出      ' + path.relative(ROOT, OUT) + '/');
console.log('  总大小    ' + (totalBytes / 1024).toFixed(0) + ' KB');
console.log('  带警告的  ' + warned + ' 首（拍数/歌词问题，见 docs/staff-audit-report.md）');
if (failed.length) { console.log(''); console.log('  ❌ 失败:'); failed.forEach(x => console.log('     ' + x)); }
console.log('');
process.exit(failed.length ? 1 : 0);
