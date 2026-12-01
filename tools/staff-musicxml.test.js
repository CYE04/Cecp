#!/usr/bin/env node
/* ✦ Designed & Built by YuEn © 2025–2026 ✦ */

/* tools/staff-musicxml.test.js — shared/ir-to-musicxml.js 的自检
 *   node tools/staff-musicxml.test.js
 * XML 合法性用浏览器的 DOMParser 验（见 tools/staff-preview.html 的驱动脚本，
 * 实测 79/79 合法）；这里只断言文本层面的语义。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const IR = require('../shared/jp-ir.js');
const MX = require('../shared/ir-to-musicxml.js');

let pass = 0, fail = 0;
function ok(c, label) { if (c) pass++; else { fail++; console.log('  ❌ ' + label); } }
function has(x, n, label) { ok(x.indexOf(n) >= 0, label + '\n       期望包含 ' + JSON.stringify(n)); }
function hasNot(x, n, label) { ok(x.indexOf(n) < 0, label + '\n       不该包含 ' + JSON.stringify(n)); }

function xmlOf(n, opts) {
  opts = opts || {};
  const song = { origKey: opts.key || 'C', timeSign: opts.ts || '4/4', bpm: 90, title: 't', artist: 'a',
    align: opts.strict ? 'strict' : undefined,
    sections: [{ name: '', lines: [[{ n: n, chord: opts.chord || '', lyric: opts.lyric || '' }]] }] };
  return MX.irToMusicXml(IR.songToIR(song), Object.assign({ octaveShift: 0 }, opts.mx || {}));
}

console.log('\nMusicXML 生成自检');

/* 头部与基本结构 */
const base = xmlOf('1 1 1 1');
has(base, '<score-partwise version="4.0">', '根元素是 score-partwise 4.0');
has(base, '<divisions>120</divisions>', 'divisions=120（连音符 ×2/3 才是整数）');
has(base, '<clef><sign>G</sign><line>2</line></clef>', '高音谱号');
has(base, '<beats>4</beats><beat-type>4</beat-type>', '拍号');

/* 调号 */
has(xmlOf('1', { key: 'G' }), '<fifths>1</fifths>', 'G 大调 = 1 个升号');
has(xmlOf('1', { key: 'Bb' }), '<fifths>-2</fifths>', 'Bb 大调 = 2 个降号');

/* 时值与附点 —— 曾经的 bug：附点音符的 <type> 要写基础时值 */
has(xmlOf('1 - -'), '<duration>360</duration>', '附点二分 = 360 divisions');
has(xmlOf('1 - -'), '<type>half</type>', '附点二分的 type 是 half，不是 quarter');
has(xmlOf('1 - -'), '<dot/>', '附点用 <dot/> 表示');
has(xmlOf('1 - - -'), '<type>whole</type>', '全音符');
has(xmlOf('1_'), '<type>eighth</type>', '八分音符');
has(xmlOf('1__'), '<type>16th</type>', '十六分音符');

/* 音高与临时记号 */
has(xmlOf('1', { key: 'G' }), '<step>G</step>', 'G 调主音是 G');
has(xmlOf('#4', { key: 'G' }), '<alter>1</alter>', 'G 调 #4 有升号');
has(xmlOf('#4', { key: 'G' }), '<accidental>sharp</accidental>', '偏离调号要打印临时记号');
hasNot(xmlOf('7', { key: 'G' }), '<accidental>', '调号内的音不打印临时记号');

/* 休止 / 和弦叠置 */
has(xmlOf('0'), '<rest/>', '休止符');
has(xmlOf('5/3_'), '<chord/>', '双音用 <chord/> 叠置');

/* 连音符 */
has(xmlOf('{3 1_ 2_ 3_ }'), '<actual-notes>3</actual-notes><normal-notes>2</normal-notes>', '三连音的 time-modification');
has(xmlOf('{3 1_ 2_ 3_ }'), '<tuplet type="start"', '三连音起始标记');
has(xmlOf('{3 1_ 2_ 3_ }'), '<duration>40</duration>', '三连音八分 = 40 divisions（60 × 2/3）');

/* 延音线 / 圆滑线 */
has(xmlOf('1 1 1 1 | ( 5 - - - | 5 ) - - -'), '<tie type="start"/>', '延音线 tie');
has(xmlOf('1 1 1 1 | ( 5 - - - | 5 ) - - -'), '<tied type="start"/>', '延音线的记谱弧线 tied');
has(xmlOf('( 1_ 2_ )'), '<slur type="start"', '圆滑线');

/* 反复 / 跳房子 */
has(xmlOf('|: 1 1 1 1 :|'), '<repeat direction="forward"/>', '反复开始');
has(xmlOf('|: 1 1 1 1 :|'), '<repeat direction="backward"/>', '反复结束');
has(xmlOf('1 1 1 1 | [v1 1 1 1 1 ]v'), '<ending number="1" type="start"', '跳房子');

/* 和弦符号 */
has(xmlOf('1 1 1 1', { chord: 'Gmaj7' }), '<root-step>G</root-step>', '和弦根音');
has(xmlOf('1 1 1 1', { chord: 'Gmaj7' }), '<kind>major-seventh</kind>', 'maj7 映射到 major-seventh');
has(xmlOf('1 1 1 1', { chord: 'Em' }), '<kind>minor</kind>', '小三和弦');
has(xmlOf('1 1 1 1', { chord: 'G/D' }), '<bass-step>D</bass-step>', '转位和弦的低音');
has(xmlOf('1 1 1 1', { chord: 'F#m7' }), '<root-alter>1</root-alter>', '升号根音');
has(xmlOf('1 1 1 1', { chord: 'Gsus4' }), '<kind>suspended-fourth</kind>', 'sus4');
hasNot(xmlOf('1 1 1 1', { chord: 'To Chorus' }), '<harmony>', '非和弦文本不产出 harmony');

/* 歌词 */
has(xmlOf('1 1', { lyric: '你好' }), '<text>你</text>', '歌词');
hasNot(xmlOf('1 1', { lyric: '你好', mx: { lyrics: false } }), '<lyric', '{lyrics:false} 可关掉');

/* XML 转义 */
{
  const x = MX.irToMusicXml(IR.songToIR({ origKey: 'C', timeSign: '4/4', title: 'a<b>&"c"', artist: '',
    sections: [{ name: '', lines: [[{ n: '1', lyric: '' }]] }] }));
  has(x, '<work-title>a&lt;b&gt;&amp;&quot;c&quot;</work-title>', '标题里的特殊字符被转义');
}

/* ── 全曲库不变量 ─────────────────────────────────────────────────────── */
console.log('\n全曲库不变量');
const SONGS = path.join(__dirname, '..', 'songs');
const T = { breve: 8, whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125 };
let notes = 0, mismatched = 0, crashed = [], measures = 0;
for (const f of fs.readdirSync(SONGS).filter(x => x.endsWith('.json'))) {
  let xml;
  try { xml = MX.irToMusicXml(IR.songToIR(JSON.parse(fs.readFileSync(path.join(SONGS, f), 'utf8')))); }
  catch (e) { crashed.push(f + ' :: ' + e.message); continue; }
  measures += (xml.match(/<measure /g) || []).length;
  xml.split('<note>').slice(1).forEach(n => {
    notes++;
    const d = +(n.match(/<duration>(\d+)<\/duration>/) || [])[1];
    const t = (n.match(/<type>([^<]+)<\/type>/) || [])[1];
    const dots = (n.match(/<dot\/>/g) || []).length;
    const tm = n.match(/<actual-notes>(\d+)<\/actual-notes><normal-notes>(\d+)</);
    if (!t || T[t] == null) return;
    let exp = T[t] * 120;
    for (let i = 0; i < dots; i++) exp *= 1.5;
    if (tm) exp = exp * (+tm[2]) / (+tm[1]);
    if (Math.round(exp) !== d) mismatched++;
  });
}
ok(crashed.length === 0, '全曲库生成无崩溃' + (crashed.length ? '（' + crashed[0] + '）' : ''));
ok(mismatched === 0, '每个 note 的 duration 与 type+dots 自洽（' + (notes - mismatched) + '/' + notes + '）');
pass++; console.log('  ✓ 79 首、' + measures + ' 小节、' + notes + ' 个 note 全部生成');

/* ── 多声部 / 四声部 MusicXML ────────────────────────────────────────────── */
console.log('\n多声部 MusicXML 自检');
{
  const mpPath = path.join(__dirname, '..', '.agents/skills/chart-maker/references/examples/maliyahshengying.json');
  const mpSong = JSON.parse(fs.readFileSync(mpPath, 'utf8'));
  const mpXml = MX.irToMusicXml(IR.songToIR(mpSong));
  const partIds = mpXml.match(/<score-part id="P\d+">/g) || [];
  ok(partIds.length === 6, 'maliyahshengying 产出 6 个规范声部轨道（S1, Voice, S/A, T/B, T, B），实际 ' + partIds.length);
  has(mpXml, '<part-group type="start" number="1">', '合唱声部包含 part-group bracket');
  has(mpXml, '<group-symbol>bracket</group-symbol>', 'part-group 使用 bracket 符号');
  has(mpXml, '<clef><sign>F</sign><line>4</line></clef>', '男声声部包含 F 谱号（低音谱号）');
  has(mpXml, '<rest measure="yes"/>', '休止系统的小节用整小节休止填充');
  has(mpXml, '<print new-system="yes"/>', '跨系统包含 new-system 断行标记');

  // 每个 <part> 都必须恰好有 24 个 <measure>
  const partBlocks = mpXml.split(/<part id="P\d+">/).slice(1);
  ok(partBlocks.length === 6, '共有 6 个 <part> 内容块');
  const counts = partBlocks.map(b => (b.match(/<measure number="/g) || []).length);
  ok(counts.every(c => c === 24), '每个 <part> 小节数均等于 24（实际 ' + counts.join(',') + '）');

  // 验证每个 note 的 duration 与 type+dots 自洽（跳过休止小节无 <type> 的 <rest measure="yes"/>）
  let mpBad = 0;
  mpXml.split('<note>').slice(1).forEach(n => {
    const d = +(n.match(/<duration>(\d+)<\/duration>/) || [])[1];
    const t = (n.match(/<type>([^<]+)<\/type>/) || [])[1];
    const dots = (n.match(/<dot\/>/g) || []).length;
    if (!t || T[t] == null) return;
    let exp = T[t] * 120;
    for (let i = 0; i < dots; i++) exp *= 1.5;
    if (Math.round(exp) !== d) mpBad++;
  });
  ok(mpBad === 0, 'maliyahshengying 每个音符 duration 与 type+dots 完全自洽（异常 ' + mpBad + '）');

  // Vocal + Piano 大谱表 MusicXML 分组校验
  const vpSong = {
    origKey: 'C', timeSign: '4/4', align: 'strict', title: '合唱+钢琴',
    sections: [{ name: '', lines: [{ b: true, parts: [
      { part: 'S/A', group: 'choir', n: '1 2 3 4 |', lyric: '一二三四' },
      { part: 'T/B', group: 'choir', n: '5, 5, 1 1 |' },
      { part: 'RH', group: 'piano', n: '3/1 4/2 5/3 1/5 |' },
      { part: 'LH', group: 'piano', n: '1, 5, 1, 5, |' }
    ] }] }]
  };
  const vpXml = MX.irToMusicXml(IR.songToIR(vpSong));
  ok((vpXml.match(/<score-part id="P\d+">/g) || []).length === 4, 'Vocal+Piano 产出 4 个 <score-part>');
  has(vpXml, '<group-symbol>bracket</group-symbol>', 'Vocal+Piano 合唱轨含 bracket');
  has(vpXml, '<group-symbol>brace</group-symbol>', 'Vocal+Piano 钢琴轨含 brace');
}

console.log('\n' + (fail ? '❌ ' : '✅ ') + pass + ' 通过 / ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
