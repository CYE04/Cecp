#!/usr/bin/env node
/* ✦ Designed & Built by YuEn © 2025–2026 ✦ */

/* tools/staff-ir.test.js — shared/jp-ir.js 的自检
 *
 *   node tools/staff-ir.test.js
 *
 * 分两部分：
 *   A. 单元断言 —— 六个硬点（PLAN §5）各自的关键行为
 *   B. 全曲库不变量 —— 时值守恒 / 时值可表达性 / 只读契约
 * 退出码非 0 = 有断言失败。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const SA = require('../shared/strict-align.js');
const IR = require('../shared/jp-ir.js');

const SONGS = path.join(__dirname, '..', 'songs');
let pass = 0, fail = 0;
function eq(actual, expected, label) {
  const a = JSON.stringify(actual), b = JSON.stringify(expected);
  if (a === b) { pass++; return; }
  fail++; console.log('  ❌ ' + label + '\n       期望 ' + b + '\n       实际 ' + a);
}
function ok(cond, label) { if (cond) pass++; else { fail++; console.log('  ❌ ' + label); } }

/* ── A. 单元断言 ──────────────────────────────────────────────────────── */
console.log('\nA. 单元断言');

/* A1 时值：1/32 为单位，四分 = 8 */
eq(IR.parseSlotToken('1').units, 8, 'A1 四分音符 = 8');
eq(IR.parseSlotToken('1_').units, 4, 'A1 八分 = 4');
eq(IR.parseSlotToken('1__').units, 2, 'A1 十六分 = 2');
eq(IR.parseSlotToken('1·').units, 12, 'A1 附点四分 = 12');
eq(IR.parseSlotToken('1·_').units, 6, 'A1 附点八分 = 6');
eq(IR.parseSlotToken('1·__').units, 3, 'A1 附点十六分 = 3（正是选 1/32 基准的原因）');
eq(IR.parseSlotToken('5_·').units, 6, 'A1 附点写在下划线后也认（曲库两种写法都有）');
eq(IR.parseSlotToken('sp').units, 0, 'A1 sp = 0 拍');
eq(IR.parseSlotToken('sp__').units, 0, 'A1 sp__ 也是 0 拍');

/* A2 音高与等音拼写（PLAN §5.6 / §6.2） */
function pitch(key, tok) {
  const p = IR.pitchOf(IR.parseSlotToken(tok), IR.normKey(key));
  return p.step + (p.alter > 0 ? '#'.repeat(p.alter) : p.alter < 0 ? 'b'.repeat(-p.alter) : '') + p.octave;
}
eq(pitch('G', '1'), 'G4', 'A2 G 调主音');
eq(pitch('G', '4'), 'C5', 'A2 G 调 4 级跨八度');
eq(pitch('G', '7'), 'F#5', 'A2 G 调 7 级带调号升号');
eq(pitch('G', '#4'), 'C#5', 'A2 G 调 #4 = C#，不是 Db');
eq(pitch('A', '#4'), 'D#5', 'A2 A 调 #4 = D#，不是 Eb');
eq(pitch('F', '#4'), 'B4', 'A2 F 调 #4 = B 本位');
eq(pitch('Bb', '4'), 'Eb5', 'A2 Bb 调 4 级 = Eb');
eq(pitch('C', '5,'), 'G3', 'A2 低八度记号');
eq(pitch('C', "1'"), 'C5', 'A2 高八度记号');

/* A3 增时线并入前音（PLAN §5.1） */
function ev(n, key) {
  const ir = IR.songToIR({ origKey: key || 'C', timeSign: '4/4', sections: [{ name: '', lines: [[{ n: n, lyric: '' }]] }] });
  const out = []; ir.sections.forEach(s => s.measures.forEach(m => m.events.forEach(e => out.push(e))));
  return out;
}
eq(ev('1 -').map(e => e.units), [16], 'A3 `1 -` 并成二分音符');
eq(ev('1 - - -').map(e => e.units), [32], 'A3 `1 - - -` 并成全音符');
eq(ev('1 - -').map(e => e.units), [24], 'A3 `1 - -` 并成附点二分');
eq(ev('1 - - -')[0].pieces, [{ units: 32, dots: 0 }], 'A3 全音符是单个符号，不用 tie');
eq(ev('1 -')[0].pieces, [{ units: 16, dots: 0 }], 'A3 二分音符是单个符号');
{ /* 跨小节的增时线要拆成 tie */
  const e = ev('1 | -');
  eq(e.length, 2, 'A3 跨小节延音拆成两个事件');
  ok(e[0].tieStart === true && e[1].tieStop === true, 'A3 跨小节延音打上 tie 标记');
  eq(e[1].pitches[0].step, e[0].pitches[0].step, 'A3 tie 两端同音高');
}

/* A4 双音取下声部（PLAN §5.4，全曲库实测 25/25） */
{
  const e = ev('5/3_');
  eq(e[0].units, 4, 'A4 `5/3_` 时值取下声部（八分），不是上声部（四分）');
  eq(e[0].kind, 'chordstack', 'A4 双音产出和弦事件');
  eq(e[0].pitches.length, 2, 'A4 双音两个音高都在');
}

/* A5 结构 token 不占时值 */
eq(ev('1 ! 1').reduce((a, e) => a + e.units, 0), 16, 'A5 断梁 `!` 不占拍');
eq(ev('1 sp sp 1').reduce((a, e) => a + e.units, 0), 16, 'A5 `sp` 不占拍');
ok(ev('1 ! 1')[1].beamBreakBefore === true, 'A5 断梁标记落在后一个音上');

/* A6 小节线与反复 */
{
  const ir = IR.songToIR({ origKey: 'C', timeSign: '4/4', sections: [{ name: '', lines: [[{ n: '1 1 1 1 |: 1 1 1 1 :|', lyric: '' }]] }] });
  const ms = ir.sections[0].measures;
  eq(ms[0].closeBarline, 'normal', 'A6 `|:` 前一小节正常收尾');
  eq(ms[1].openBarline, 'repeat-start', 'A6 `|:` 开启反复');
  eq(ms[1].closeBarline, 'repeat-end', 'A6 `:|` 结束反复');
}
eq(IR.splitBarNav('||coda'), { bar: '||', nav: 'coda' }, 'A6 小节线+导航记号组合');
eq(IR.splitBarNav('*segno'), { bar: null, nav: 'segno' }, 'A6 独立导航记号');

/* A7 时值拆分 */
eq(IR.splitDurable(32).pieces, [{ units: 32, dots: 0 }], 'A7 全音符');
eq(IR.splitDurable(20).pieces, [{ units: 16, dots: 0 }, { units: 4, dots: 0 }], 'A7 20 = 二分 + 八分');
ok(IR.splitDurable(20).remainder === 0, 'A7 拆分无余数');

/* A8 格尾/格首跳房子、行末满小节隐式收线与段落标记提取 */
{
  const irVolta = IR.songToIR({
    origKey: 'Bb', timeSign: '4/4', align: 'strict',
    sections: [{ name: '', lines: [
      [{ n: '( 4 4_ ) 3_ 4_ 3__ ( 4__ 4__ ) ([ 5·_ | [v2 ]v', chord: 'Cm7 @ @ @ @ @ @ @ @', lyric: '你 @ @ @ @ @ @ @ @' }],
      [{ n: '[v1 ]v 0 0_ 1_ 7,_ 1_ ( 2_ 1_ ) :|', chord: '@ @ @ @ @ @ @ @', lyric: '@ @ @ @ @ @ @ @' }]
    ] }]
  });
  eq(irVolta.sections[0].measures[0].volta, '2', 'A8 格尾 `| [v2 ]v` 提到格首并挂到当前小节');
  eq(irVolta.sections[0].measures[1].volta, '1', 'A8 格首 `[v1 ]v` 不被立即清空，仍挂到当前小节');
}
{
  /* 行末恰好满一小节且漏写 `|` 时应自动切分；半小节跨行应保持合并 */
  const irFull = IR.songToIR({
    origKey: 'G', timeSign: '4/4',
    sections: [{ name: '', lines: [
      [{ n: '1 2 3 4', lyric: '一二三四' }],
      [{ n: '5 - - - |', lyric: '五' }]
    ] }]
  });
  eq(irFull.sections[0].measures.length, 2, 'A8 行末满一小节且漏 `|` 时自动切分为两小节');
  ok(irFull.sections[0].measures[0].ok && irFull.sections[0].measures[1].ok, 'A8 自动切分后两小节均拍数精确');

  const irHalf = IR.songToIR({
    origKey: 'G', timeSign: '4/4',
    sections: [{ name: '', lines: [
      [{ n: '1 2', lyric: '一二' }],
      [{ n: '3 4 |', lyric: '三四' }]
    ] }]
  });
  eq(irHalf.sections[0].measures.length, 1, 'A8 行末半小节合法跨行继续合并');
  ok(irHalf.sections[0].measures[0].ok, 'A8 半小节跨行合并后拍数精确');
}
{
  const irStrictLbl = IR.songToIR({
    origKey: 'G', timeSign: '4/4', align: 'strict',
    sections: [{ name: '', lines: [
      [{ n: '1 - - - |', chord: 'G @', lyric: '主 @' }, { label: 'Fine', dx: 222, dy: 105 }],
      [{ n: '2 - - - |', chord: 'D @', lyric: '神 @' }, { label: 'Chorus', dx: 171, dy: -113 }],
      [{ chord: '', lyric: '' }, { label: 'To Chorus', style: 'jump', dx: 629, dy: -126 }]
    ] }]
  });
  eq(irStrictLbl.sections[0].labels.map(l => ({ text: l.text, srcLine: l.srcLine, style: l.style })), [
    { text: 'Fine', srcLine: '0/0', style: 'section' },
    { text: 'Chorus', srcLine: '0/0', style: 'section' },
    { text: 'To Chorus', srcLine: '0/1', style: 'jump' }
  ], 'A8 严格模式 label 按负 dy 上移归行，正 dy 留在原行，空行夹回最后有效行');

  const irLooseLbl = IR.songToIR({
    origKey: 'C', timeSign: '4/4',
    sections: [{ name: '', lines: [
      [{ n: '1 2 3 4 |', lyric: '一二三四' }, { label: 'Chorus' }, { n: '5 - - - |', lyric: '爱' }, { label: 'Fine', style: 'jump' }],
      [{ n: '1 2', lyric: '息。' }, { label: 'Chorus' }, { n: '3 4 |', lyric: '我不' }]
    ] }]
  });
  eq(irLooseLbl.sections[0].labels.map(l => ({ text: l.text, measureNo: l.measureNo, eventIdx: l.eventIdx, atBarEnd: l.atBarEnd })), [
    { text: 'Chorus', measureNo: 2, eventIdx: 0, atBarEnd: false },
    { text: 'Fine', measureNo: 2, eventIdx: null, atBarEnd: true },
    { text: 'Chorus', measureNo: 3, eventIdx: 2, atBarEnd: false }
  ], 'A8 非严格模式 label 精确锚定到小节与事件序号（含小节中段）');

  /* 严格模式列宽模型：精确锚定至音符事件 / 小节末线 */
  const irExactStrict = IR.songToIR({
    origKey: 'Bb', timeSign: '4/4', align: 'strict',
    sections: [{ name: '', lines: [
      [
        { n: "5_ ]) 5_ ~ ( 5 - - | 5 ) 0_ 5_ ! 5_ 1'_ ! 7_ ( 1'_ |:", chord: 'Fsus4@@@@F7 @ @ @ @ @ @ @ @ @ @ @', lyric: '爱。@@@@@@唯有你配得 @ @ @ @ @ @ @ @ @ @ @' },
        { label: 'Chorus', dx: 169, dy: 44 }
      ],
      [
        { n: '1 - - - |', chord: 'Bb @', lyric: '赞 @' },
        { label: 'Pre-Chorus', dx: 11, dy: 137 }
      ],
      [
        { n: '1 - - - ||/ 5 ) 0_ 5,_ ! 4·_ 3__ ||', chord: 'G @@@@E @ @ @ @', lyric: '你。@@@@神!) 我们的 @ @ @ @' },
        { label: 'Fine', dx: 70, dy: 105 },
        { label: '1=A', dx: 120, dy: 71 }
      ]
    ] }]
  });
  eq(irExactStrict.sections[0].labels.map(l => ({ text: l.text, srcLine: l.srcLine, measureNo: l.measureNo, eventIdx: l.eventIdx, atBarEnd: l.atBarEnd })), [
    { text: 'Chorus', srcLine: '0/0', measureNo: 2, eventIdx: 1, atBarEnd: false },
    { text: 'Pre-Chorus', srcLine: '0/2', measureNo: 4, eventIdx: 0, atBarEnd: false },
    { text: 'Fine', srcLine: '0/2', measureNo: 4, eventIdx: null, atBarEnd: true },
    { text: '1=A', srcLine: '0/2', measureNo: 5, eventIdx: 0, atBarEnd: false }
  ], 'A8 严格模式列宽模型锚定到准确小节、事件序号及行末跳转线');
}

/* ── B. 全曲库不变量 ─────────────────────────────────────────────────── */
console.log('\nB. 全曲库不变量');
const files = fs.readdirSync(SONGS).filter(f => f.endsWith('.json')).sort();
let consOK = 0, consBad = [], evTotal = 0, evBad = 0, crashed = [];

function deepFreeze(o) {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.keys(o).forEach(k => deepFreeze(o[k])); }
  return o;
}

for (const f of files) {
  const song = JSON.parse(fs.readFileSync(path.join(SONGS, f), 'utf8'));
  /* B3 只读契约：冻结后仍能跑通（严格模式下写入会抛错） */
  deepFreeze(song);
  let ir;
  try { ir = IR.songToIR(song); } catch (e) { crashed.push(f + ': ' + e.message); continue; }

  /* B1 时值守恒：转换前后总时值相等 */
  let before = 0;
  for (const sec of song.sections || []) for (const l of sec.lines || []) {
    const segs = Array.isArray(l) ? l : (l.line || []);
    for (const g of segs) {
      if (!g || typeof g !== 'object' || typeof g.label === 'string' || !g.n) continue;
      for (const t of SA.tokenizeN(g.n)) {
        if (!SA.isDualAtom(t)) continue;
        const side = /[\/／]/.test(t) && t.length > 2 ? (t.split(/[\/／]/)[1] || 'sp') : t;
        const p = IR.parseSlotToken(side); if (p) before += p.units;
      }
    }
  }
  let after = 0;
  ir.sections.forEach(s => s.measures.forEach(m => m.events.forEach(e => {
    after += e.units; evTotal++;
    if (e.pieces.reduce((a, p) => a + p.units, 0) !== e.units) evBad++;
  })));
  if (before === after) consOK++; else consBad.push(f + ' 前' + before + ' 后' + after);
}

ok(crashed.length === 0, 'B0 全曲库无崩溃' + (crashed.length ? '（' + crashed.slice(0, 3).join('; ') + '）' : ''));
ok(consBad.length === 0, 'B1 时值守恒 ' + consOK + '/' + files.length + (consBad.length ? '（' + consBad.slice(0, 3).join('; ') + '）' : ''));
ok(evBad === 0, 'B2 时值可表达性 ' + (evTotal - evBad) + '/' + evTotal + ' 个事件');
ok(true, 'B3 只读契约：全曲库 deepFreeze 后转换不抛错');

/* B4 延音线必须闭合 —— 悬空的 tieStart 会让 abcjs 画出横跨整行的弧线
   （SVG class 同时出现 abcjs-start-edge 和 abcjs-end-edge，2026-09-10 用户报的 bug）。 */
{
  let dangling = 0;
  const same = (a, b) => a && b && a.pitches.length === b.pitches.length && a.pitches.length > 0 &&
    a.pitches.every((p, k) => p.step === b.pitches[k].step && p.alter === b.pitches[k].alter && p.octave === b.pitches[k].octave);
  for (const f of files) {
    const ir = IR.songToIR(JSON.parse(fs.readFileSync(path.join(SONGS, f), 'utf8')));
    const flat = [];
    ir.sections.forEach(s => s.measures.forEach(m => m.events.forEach(e => flat.push(e))));
    flat.forEach((e, i) => { if (e.tieStart && !same(e, flat[i + 1])) dangling++; });
  }
  ok(dangling === 0, 'B4 全曲库无悬空延音线（实测应为 0，出现 ' + dangling + ' 条）');
}

/* B6 不能有「退化圆滑线」——开收落在同一个音上。
   ABC 写成 `(G4)` 时 abcjs 找不到第二个端点，会把弧画到行边缘，
   在谱上表现为一条横跨整行的长弧（2026-09-10 用户报的 bug，全库曾有 180 条）。 */
{
  let degenerate = 0;
  for (const f of files) {
    const ir = IR.songToIR(JSON.parse(fs.readFileSync(path.join(SONGS, f), 'utf8')));
    const flat = [];
    ir.sections.forEach(s => s.measures.forEach(m => m.events.forEach(e => flat.push(e))));
    const st = {}, sp = {};
    flat.forEach((e, i) => {
      (e.slurStarts || []).forEach(id => st[id] = i);
      (e.slurStops || []).forEach(id => sp[id] = i);
    });
    Object.keys(st).forEach(id => { if (sp[id] === st[id]) degenerate++; });
  }
  ok(degenerate === 0, 'B6 全曲库无退化圆滑线（应为 0，出现 ' + degenerate + ' 条）');
}

/* B7 退化圆滑线的直接构造：`( 5 sp )` 组里只有一个发声事件 */
{
  const mk = n => ({ origKey: 'C', timeSign: '4/4', sections: [{ name: '', lines: [[{ n: n, lyric: '' }]] }] });
  const ir = IR.songToIR(mk('1 ( 5 sp ) 1 1'));
  const flat = [];
  ir.sections.forEach(s => s.measures.forEach(m => m.events.forEach(e => flat.push(e))));
  const anyStart = flat.some(e => (e.slurStarts || []).length);
  ok(!anyStart, 'B7 `( 5 sp )` 只剩一个音 → 圆滑线被丢弃，不产出 `(G8)`');
  const ir2 = IR.songToIR(mk('1 ( 5 3 ) 1'));
  const flat2 = [];
  ir2.sections.forEach(s => s.measures.forEach(m => m.events.forEach(e => flat2.push(e))));
  ok(flat2.some(e => (e.slurStarts || []).length), 'B7 正常的两音圆滑线要保留');
}

/* B8 和弦移调与简谱逐字一致 ——
   从 musiclib.js 抽出**原版** trChordToken 一族（与 youth-engine.js 逐字相同），
   对全曲库出现过的每个和弦 × 12 个移调量 × ♭/# 两种写法，逐一比对 jp-ir 的输出。
   五线谱与简谱上的和弦只要有一个字不同，吉他手就会困惑。 */
{
  const src = fs.readFileSync(path.join(__dirname, '..', 'musiclib-react-migration', 'public', 'musiclib.js'), 'utf8');
  const grab = re => { const m = src.match(re); if (!m) throw new Error('musiclib.js 里找不到：' + re); return m[0]; };
  const lib = [
    grab(/const NOTE_MAP=\{[^}]*\};/),
    grab(/const NOTES_SHARP=\[[^\]]*\];/), grab(/const NOTES_FLAT =\[[^\]]*\];/),
    grab(/const FLAT_KEYS=new Set\(\[[^\]]*\]\);/), grab(/const USE_FLAT_MINOR_ROOTS=new Set\(\[[^\]]*\]\);/),
    grab(/function parseKeyName\(key\)\{[\s\S]*?\n  \}/),
    grab(/function needFlat\(root,suf\)\{[\s\S]*?\n  \}/),
    grab(/function trKeyName\(key,st,useFlat\)\{[\s\S]*?\n  \}/),
    grab(/function trBass\(bass,st,useFlat\)\{[\s\S]*?\n  \}/),
    grab(/function isChordLikeToken\(token\)\{[\s\S]*?\n  \}/),
    grab(/function trChordToken\(ch,st,useFlat\)\{[\s\S]*?\n  \}\n/)
  ].join('\n');
  const ref = new Function(lib + '\nreturn trChordToken;')();

  const SA2 = require('../shared/strict-align.js');
  const chords = new Set();
  for (const f of files) {
    const song = JSON.parse(fs.readFileSync(path.join(SONGS, f), 'utf8'));
    (song.sections || []).forEach(sec => (sec.lines || []).forEach(l => {
      const segs = Array.isArray(l) ? l : (l.line || []);
      segs.forEach(g => {
        if (!g || !g.chord) return;
        String(g.chord).replace(/\{sp\}/g, ' ').split(/[\sㅤ　@]+/).forEach(t => { if (t) chords.add(t); });
        if (song.align === 'strict') SA2.tokenizeChord(String(g.chord)).forEach(t => { if (t && t !== '@') chords.add(t); });
      });
    }));
  }
  let cmp = 0, diff = [];
  for (const c of chords) for (let st = 0; st < 12; st++) for (const fl of [true, false]) {
    cmp++;
    const a = ref(c, st, fl), b = IR.trChordToken(c, st, fl);
    if (a !== b && diff.length < 5) diff.push(c + ' st=' + st + ' flat=' + fl + '  musiclib=' + a + '  jp-ir=' + b);
  }
  ok(diff.length === 0, 'B8 和弦移调与 musiclib 逐字一致（' + chords.size + ' 个和弦 × 12 × 2 = ' + cmp + ' 次比对）' +
    (diff.length ? '\n       ' + diff.join('\n       ') : ''));
}

/* B9 移调后五线谱和弦确实跟着变（2026-09-11 用户报的 bug：音符移了、和弦没移） */
{
  const song = JSON.parse(fs.readFileSync(path.join(SONGS, 'lianmindeai.json'), 'utf8'));
  const firstChords = key => {
    const ir = IR.songToIR(song, { key });
    const out = [];
    ir.sections.forEach(s => s.measures.forEach(m => m.events.forEach(e => { if (e.chordSymbol && out.length < 3) out.push(e.chordSymbol); })));
    return out.join(' ');
  };
  ok(firstChords('G') === 'Cmaj7 D Em', 'B9 原调 G：Cmaj7 D Em（实际 ' + firstChords('G') + '）');
  ok(firstChords('A') === 'Dmaj7 E F#m', 'B9 移到 A：Dmaj7 E F#m（实际 ' + firstChords('A') + '）');
  ok(firstChords('Bb') === 'Ebmaj7 F Gm', 'B9 移到 Bb：Ebmaj7 F Gm（实际 ' + firstChords('Bb') + '）');
}

/* B10 ♯ 模式下的理论调（D#/G#/A#）五线谱要用实用调号，和弦仍按用户写法 */
{
  const song = JSON.parse(fs.readFileSync(path.join(SONGS, 'lianmindeai.json'), 'utf8'));
  for (const [req, real] of [['A#', 'Bb'], ['D#', 'Eb'], ['G#', 'Ab']]) {
    const ir = IR.songToIR(song, { key: req, chordFlat: false });
    ok(ir.meta.key === real, 'B10 ' + req + ' 的五线谱调号用 ' + real + '（实际 ' + ir.meta.key + '）');
    let dbl = 0;
    ir.sections.forEach(s => s.measures.forEach(m => m.events.forEach(e => e.pitches.forEach(p => { if (Math.abs(p.alter) > 1) dbl++; }))));
    ok(dbl === 0, 'B10 ' + req + ' 不出现重升/重降（实际 ' + dbl + ' 个）');
    const ch = [];
    ir.sections.forEach(s => s.measures.forEach(m => m.events.forEach(e => { if (e.chordSymbol && ch.length < 1) ch.push(e.chordSymbol); })));
    ok(ch[0] && ch[0].indexOf('#') >= 0, 'B10 ' + req + ' 的和弦仍按 ♯ 写法（实际 ' + ch[0] + '）');
  }
}

/* B5 `~` 记号：两端同高才连，不同高要拒绝而不是硬连 */
{
  const mk = n => ({ origKey: 'C', timeSign: '4/4', sections: [{ name: '', lines: [[{ n: n, lyric: '' }]] }] });
  const evs = ir => { const o = []; ir.sections.forEach(s => s.measures.forEach(m => m.events.forEach(e => o.push(e)))); return o; };
  const a = evs(IR.songToIR(mk('1 ~ 1')));
  ok(a[0].tieStart === true && a[1].tieStop === true, 'B5 `~` 两端同高 → 连成延音线');
  const b = evs(IR.songToIR(mk('1 ~ 2')));
  ok(!b[0].tieStart, 'B5 `~` 两端不同高 → 不连（否则 abcjs 画悬空弧）');
  const c = IR.songToIR(mk('1 ~ 2'));
  ok(c.warnings.some(w => w.code === 'TIE_PITCH_MISMATCH'), 'B5 两端不同高要产出警告');
}

/* B11 多声部 / 四声部（《马利亚和圣婴》+ 声部拍数错位校验） */
{
  const mpPath = path.join(__dirname, '..', '.agents/skills/chart-maker/references/examples/maliyahshengying.json');
  const mpSong = JSON.parse(fs.readFileSync(mpPath, 'utf8'));
  const frozenBefore = JSON.stringify(mpSong);

  const irBb = IR.songToIR(mpSong);
  ok(irBb.meta.multiPart === true, 'B11 maliyahshengying 识别为 multiPart');
  ok(irBb.meta.key === 'Bb', 'B11 原调 Bb（实际 ' + irBb.meta.key + '）');
  eq(irBb.systems.length, 6, 'B11 6 行 system');
  eq(irBb.systems.map(s => s.voices.length), [1, 1, 2, 3, 3, 4], 'B11 每行声部数 1,1,2,3,3,4');
  ok(irBb.systems[2].voices[1].clef === 'bass' && irBb.systems[2].voices[1].octaveShift === -1,
    'B11 T/B 推断低音谱号且 octaveShift=-1');
  ok(irBb.systems[4].voices[0].group === 'solo' && irBb.systems[4].voices[0].clef === 'treble',
    'B11 S1 识别为 solo + 高音谱号');
  ok(!irBb.warnings.some(w => w.code === 'PART_BEAT_MISMATCH'), 'B11 maliyahshengying 无跨声部拍数警告');
  const sumBb = IR.summarize(irBb);
  ok(sumBb.exact === sumBb.total && sumBb.suspicious === 0, 'B11 summarize 全部对齐（' + sumBb.exact + '/' + sumBb.total + '）');
  ok(JSON.stringify(mpSong) === frozenBefore, 'B11 只读契约：song 对象未被修改');

  const irC = IR.songToIR(mpSong, { key: 'C' });
  ok(irC.meta.key === 'C', 'B11 移调到 C（实际 ' + irC.meta.key + '）');
  ok(irC.meta.octaveShift === 0, 'B11 C 调高音声部 octaveShift=0（实际 ' + irC.meta.octaveShift + '）');

  // 跨声部拍数不一致应产出 PART_BEAT_MISMATCH
  const badMp = {
    origKey: 'C', timeSign: '4/4', align: 'strict',
    sections: [{ name: '', lines: [{ b: true, parts: [
      { part: 'S/A', segs: [{ chord: '', n: '1 1 1 1 | 2 - - -', lyric: 'abcdefgh' }] },
      { part: 'T/B', segs: [{ chord: '', n: '5 5 5 | 5 - - -', lyric: '' }] }
    ] }] }]
  };
  const irBad = IR.songToIR(badMp);
  ok(irBad.warnings.some(w => w.code === 'PART_BEAT_MISMATCH'), 'B11 跨声部拍数不一致产生 PART_BEAT_MISMATCH');

  // 含独立钢琴伴奏 (group: "piano") 的推导与属性保留
  const vpSong = {
    origKey: 'C', timeSign: '4/4', align: 'strict', title: '合唱+钢琴',
    sections: [{ name: '', lines: [{ b: true, parts: [
      { part: 'S/A', group: 'choir', n: '1 2 3 4 |', lyric: '一二三四' },
      { part: 'T/B', group: 'choir', n: '5, 5, 1 1 |' },
      { part: 'RH', group: 'piano', n: '3/1 4/2 5/3 1/5 |' },
      { part: 'LH', group: 'piano', n: '1, 5, 1, 5, |' }
    ] }] }]
  };
  const vpIr = IR.songToIR(vpSong);
  ok(vpIr.meta.hasPiano === true, 'B11 Vocal+Piano 识别 meta.hasPiano=true');
  ok(vpIr.systems[0].voices[2].group === 'piano' && vpIr.systems[0].voices[2].clef === 'treble',
    'B11 RH 识别为 piano + 高音谱号');
  ok(vpIr.systems[0].voices[3].group === 'piano' && vpIr.systems[0].voices[3].clef === 'bass' && vpIr.systems[0].voices[3].octaveShift === -1,
    'B11 LH 识别为 piano + 低音谱号 octaveShift=-1');
}

console.log('\n' + (fail ? '❌ ' : '✅ ') + pass + ' 通过 / ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
