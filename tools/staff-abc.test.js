#!/usr/bin/env node
/* ✦ Designed & Built by YuEn © 2025–2026 ✦ */

/* tools/staff-abc.test.js — shared/ir-to-abc.js 的自检（ABC 文本层）
 *
 *   node tools/staff-abc.test.js
 *
 * PLAN §5 的六个硬点 + §6 的 ABC 映射细则，逐条断言生成的 ABC 文本。
 * 不依赖 abcjs（abcjs 的 UMD 在 node 里导出为空对象）；渲染验收在浏览器里做，
 * 见 tools/staff-preview.html。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const IR = require('../shared/jp-ir.js');
const A = require('../shared/ir-to-abc.js');

let pass = 0, fail = 0;
function has(abc, needle, label) {
  if (abc.indexOf(needle) >= 0) { pass++; return; }
  fail++; console.log('  ❌ ' + label + '\n       期望包含 ' + JSON.stringify(needle) + '\n       实际 ' + JSON.stringify(body(abc)));
}
function hasNot(abc, needle, label) {
  if (abc.indexOf(needle) < 0) { pass++; return; }
  fail++; console.log('  ❌ ' + label + '\n       不该包含 ' + JSON.stringify(needle) + '\n       实际 ' + JSON.stringify(body(abc)));
}
function eq(a, b, label) {
  if (JSON.stringify(a) === JSON.stringify(b)) { pass++; return; }
  fail++; console.log('  ❌ ' + label + '\n       期望 ' + JSON.stringify(b) + '\n       实际 ' + JSON.stringify(a));
}
function body(abc) { return abc.split('\n').filter(l => l && !/^[A-Zw]:/.test(l) && !l.startsWith('%%')).join(' ').trim(); }

function abcOf(n, opts) {
  opts = opts || {};
  const song = {
    origKey: opts.key || 'C', timeSign: opts.ts || '4/4', bpm: 90, title: 't', artist: '',
    align: opts.strict ? 'strict' : undefined,
    sections: [{ name: '', lines: [[{ n: n, chord: opts.chord || '', lyric: opts.lyric || '' }]] }]
  };
  const ir = IR.songToIR(song, { crossBarTies: opts.crossBarTies });
  return A.irToAbc(ir, Object.assign({ wrapMeasures: 99, octaveShift: 0 }, opts.abc || {}));
}

console.log('\nABC 生成自检');

{
  const song={title:'祷告中同行',origKey:'F',timeSign:'4/4',bpm:70,sections:[
    {name:'祷告中同行',lines:[[{n:'1 2 3 4 |',lyric:'当一切都'}]]},
    {name:'副歌',lines:[[{n:'5 - - - |',lyric:'爱'}]]}
  ]};
  const abc=A.irToAbc(IR.songToIR(song));
  has(abc,'T:祷告中同行','歌名保留');
  hasNot(abc,'%%text 祷告中同行','与歌名相同的段名不重复显示为第二个标题');
  has(abc,'%%text 副歌','其它段名保留');
}

/* ── §6.1 基准时值 ── */
has(abcOf('1'), 'L:1/32', '§6.1 基准时值用 L:1/32（曲库有附点十六分音符）');
has(abcOf('1', { ts: '3/4' }), 'M:3/4', '§6.1 拍号写进头部');
has(abcOf('1', { key: 'G' }), 'K:G', '§6.2 调号写进头部');
has(abcOf('1', { key: 'b' }), 'K:B', '§6.2 小写调名规范化（test.json 写的是 "b"）');

/* ── §5.1 增时线 ── */
eq(body(abcOf('1 - - -')), 'C32 |', '§5.1 `1 - - -` → 全音符，不是四个音');
eq(body(abcOf('1 -')), 'C16 |', '§5.1 `1 -` → 二分音符');
eq(body(abcOf('1 - -')), 'C24 |', '§5.1 `1 - -` → 附点二分');
has(abcOf('1 1 1 1 | -'), 'C8- | C8', '§5.1 跨小节延音 → 拆成两个音符用 tie 连');

/* ── §5.2 跨小节弧线 = 延音线（2026-09-09 定案）── */
has(abcOf('1 1 1 1 | ( 5 - - - | 5 ) - - -'), 'G32- | G32', '§5.2 同音跨小节 → 延音线 tie');
hasNot(abcOf('1 1 1 1 | ( 5 - - - | 5 ) - - -'), '(G32', '§5.2 认成延音线后不再输出圆滑线');
has(abcOf('1 1 1 1 | ( 5 - - - | 5 ) - - -', { crossBarTies: false }), '(G32', '§5.2 关掉判定则退回圆滑线（对照演示用）');
has(abcOf('1 1 1 1 | 1 1 1 4_ ( 4_ | 5 ) - - -'), '(F4', '§5.2 两端异音 → 保持圆滑线');
eq(body(abcOf('1 1 1 1 | 1 1 1 4_ ( 4_ | 5 ) - - -')),
   body(abcOf('1 1 1 1 | 1 1 1 4_ ( 4_ | 5 ) - - -', { crossBarTies: false })),
   '§5.2 【对照组】两端异音时，开/关判定的输出必须完全一致');
has(abcOf('( 1_ 2_ 3_ 4_ )'), '(C4D4E4F4)', '§5.2 小节内的弧线不动，仍是圆滑线');
has(abcOf('( 1_ 2_ ) 3_ 4_', { lyric: '一 二 三' }), '(C4D4) E4F4', '有歌词的 4/4 小节按四分拍分组连梁');
has(abcOf('1_ ! 2_ 3_ 4_'), 'C4 D4 E4F4', '断梁 `!` 打断符杠连梁');
has(abcOf('1_ 2_ 3_ 4_ 5_ 6_', { ts: '6/8' }), 'C4D4E4 F4G4A4', '6/8 复拍子按三八拍分组连梁');
has(abcOf('0_ 1_ 2_ 3_'), 'z4 C4 D4E4', '休止符不参与连梁');

/* ── ABC 语法顺序（踩过的坑）── */
has(abcOf('1 1 1 1 | ( 5 - - - | 5 ) - - -'), 'G32- |', 'ABC 顺序：tie `-` 紧跟音符');
hasNot(abcOf('( 1_ 2_ | 2_ 1_ )'), ')-', 'ABC 顺序：`-` 绝不能写在 `)` 后面（abcjs 会丢弃）');
has(abcOf('3^'), 'HE8', 'ABC 顺序：延长记号是**前缀**装饰');

/* ── §5.3 跳房子 ── */
has(abcOf('1 1 1 1 | [v1 1 1 1 1 ]v'), '[1 ', '§5.3 数字跳房子 → ABC 的 `[1`');
has(abcOf('1 1 1 1 | 2 - - 1·_ 7,__ [v1 ]v :|'), '| [1 D24 C6B,2 :|', '§5.3 格尾 `[v1 ]v` 提到该小节前并正确标出 `[1`');
has(abcOf('1 1 1 1 | ( 4 4_ ) 3_ 4_ 3__ 4__ 5·_ | [v2 ]v'), '| [2 (F8 F4)E4 F4E2F2 G6 |', '§5.3 格尾 `| [v2 ]v` 提到该小节前并保留 `[2`');
has(abcOf('1 1 1 1 | [v1 ]v 1 1 1 1 :|'), '| [1 C8 C8 C8 C8 :|', '§5.3 格首 `[v1 ]v` 连写时推迟收括号');
has(abcOf('1 1 1 1 | [v:最后一遍] 1 1 1 1 ]v'), '"^最后一遍"', '§5.3 文字标签 → 文本标注，不塞进 `[`');
hasNot(abcOf('1 1 1 1 | [v:最后一遍] 1 1 1 1 ]v'), '[最后一遍', '§5.3 文字标签绝不能写成 `[文字`（会被当和弦括号）');
{
  const irEmpty = IR.songToIR({
    origKey: 'C', timeSign: '4/4', bpm: 80, title: 't',
    sections: [{ name: '', lines: [[{ n: '1 1 1 1 | 2 - - - | [v2', lyric: '' }, { n: 'sp sp | 3 - - - ||', lyric: '' }]] }]
  });
  const abcEmpty = A.irToAbc(irEmpty, { octaveShift: 0 });
  has(abcEmpty, '| [2 E32 ||', '空格小节后的跳房子会前移到下一个实音小节，不产生空小节');
  hasNot(abcEmpty, '[2 |', '不产出 `[2 |` 空小节');
}
{
  const longSub = '赞美之泉【赞美中信心不断升起】(2022)(诗33:8-9;创2:7;诗145:10-21;诗19:1) 郑懋柔、游智婷词 游智婷曲';
  const irSub = IR.songToIR({ origKey: 'G', timeSign: '4/4', title: '我们的神', sub: longSub, sections: [{ name: '', lines: [[{ n: '1 - - - |', lyric: '主' }]] }] });
  const abcSub = A.irToAbc(irSub);
  const tLines = abcSub.split('\n').filter(l => l.startsWith('T:'));
  eq(tLines.length >= 3, true, '超长副标题折成多行 T: 避免被裁切（实际 ' + tLines.length + ' 行）');
}

/* ── §5.4 上下双音 ── */
has(abcOf('5/3_'), '[EG]4', '§5.4 双音 → ABC 和弦（低音在前），时值取下声部（八分=4）');
hasNot(abcOf('5/3_'), '[EG]8', '§5.4 不能取上声部的四分音符');

/* ── §5.5 歌词（Risk-2：默认不出）── */
has(abcOf('1 1', { strict: true, lyric: '你 好' }), 'w: 你 好', '§5.5 strict 歌输出精确歌词');
has(abcOf('1 1', { lyric: '你好' }), 'w: 你 好', '§5.5 非 strict 歌也输出歌词（2026-09-09 改）');
hasNot(abcOf('1 1', { lyric: '你好', abc: { lyrics: false } }), 'w:', '§5.5 {lyrics:false} 可关掉');
has(abcOf('( 1_ 2_ ) 3 3', { lyric: '一 二 三' }), 'w: 一 _ 二 三', '§5.5 括号组=一字多音：组内非首音写 `_`');
has(abcOf('1 1 1 1 | ( 5 - - - | 5 ) - - -', { lyric: '一 二 三 四 五' }), '_', '§5.5 延音线后半段也写 `_`');
has(abcOf('1 1 1 1 | 1 1 1 1', { lyric: '一 二 三 四' }), '| ', '§5.5 w: 行在小节线处放 `|` 重同步');

/* ── §6.3 和弦 / 小节线 / 休止 ── */
has(abcOf('1 1 1 1', { chord: 'Gmaj7' }), '"Gmaj7"C8', '§6.3 和弦符号在音符前（非 strict 歌也要有）');
has(abcOf('1 1 1 1', { strict: true, chord: 'Gmaj7 @ @ @' }), '"Gmaj7"C8', '§6.3 strict 歌的和弦');
has(abcOf('1 1 1 1', { chord: 'C G' }), '"C"C8', '§6.3 多和弦：第一个落在第一个音');
has(abcOf('1 1 1 1', { chord: 'C G' }), '"G"C8', '§6.3 多和弦：第二个铺到后半');
has(abcOf('1 1 1 1', { chord: 'C/E,G' }), '"G""C/E"C8', '§6.3 双和弦分层：原数据第一项在下，第二项在上，斜杠低音保留');
has(abcOf('1 1 1 1', { strict: true, chord: 'C,G/B @ @ @' }), '"G/B""C"C8', '§6.3 strict 双和弦顺序与简谱一致');
has(abcOf('1 1 1 1', { chord: 'C,G/B,D' }), '"D""G/B""C"C8', '§6.3 三层和弦全部保留');
has(abcOf('0 0'), 'z8 z8', '§6.3 休止符 → z');
has(abcOf('1 1 1 1 ||'), '||', '§6.3 双小节线');
has(abcOf('1 1 1 1 |]'), '|]', '§6.3 终止线');
has(abcOf('|: 1 1 1 1 :|'), '|:', '§6.3 反复开始');
has(abcOf('|: 1 1 1 1 :|'), ':|', '§6.3 反复结束');

/* ── 调号与临时记号 ── */
hasNot(abcOf('7', { key: 'G' }), '^F', '调号：G 大调的 7 级(F#)由调号带出，不再写临时升号');
has(abcOf('#4', { key: 'G' }), '^c', '调号：G 大调的 #4(C#5，ABC 里 C5 是小写 c)要写临时升号');
has(abcOf('b7', { key: 'G' }), '=f', '调号：G 大调的 b7 是 F 本位 → 写还原号，不是降号');
hasNot(abcOf('1 1 1 1 | 4', { key: 'F' }), '_B', '调号：F 大调 4 级 = Bb，由调号带出，不写临时降号');

/* ── §5.6 八度平移 ── */
eq(body(abcOf('1', { key: 'C', abc: { octaveShift: 0 } })), 'C8 |', '§5.6 不平移');
eq(body(abcOf('1', { key: 'C', abc: { octaveShift: 1 } })), 'c8 |', '§5.6 上移一个八度');

/* ── 全曲库冒烟 ── */
console.log('\n全曲库冒烟');
const SONGS = path.join(__dirname, '..', 'songs');
let n = 0, empty = [], crashed = [];
for (const f of fs.readdirSync(SONGS).filter(x => x.endsWith('.json'))) {
  try {
    const ir = IR.songToIR(JSON.parse(fs.readFileSync(path.join(SONGS, f), 'utf8')));
    const abc = A.irToAbc(ir);
    n++;
    if (!/[A-Ga-g]\d/.test(abc)) empty.push(f);
    /* 括号必须配平 */
    /* 括号必须**良构**：全程深度不为负，且最终归零 */
    let d = 0, neg = false;
    /* 只数**乐谱行**的括号：歌词行 w: 里的中英文括号不是圆滑线（曾误报 womendeshen-zanmei） */
    const musicOnly = abc.split('\n')
      .filter(l => l && !/^[A-Za-z]:/.test(l) && !l.startsWith('%%'))
      .join('\n').replace(/"[^"]*"/g, '');
    for (const ch of musicOnly) { if (ch === '(') d++; else if (ch === ')') { d--; if (d < 0) neg = true; } }
    if (d !== 0 || neg) { fail++; console.log('  ❌ ' + f + ' 圆滑线括号不良构（净 ' + d + (neg ? '，中途出现过负深度' : '') + '）'); }
  } catch (e) { crashed.push(f + ' :: ' + e.message); }
}
eq(crashed, [], '全曲库生成 ABC 无崩溃');
eq(empty, [], '全曲库生成的 ABC 都含实际音符');
pass++; console.log('  ✓ ' + n + ' 首全部生成 ABC，圆滑线括号全部配平');

/* ── 音高回环校验：把 IR 的绝对音高反推回音级，必须等于原始 token 的音级 ──
   比肉眼看图强得多：逐音覆盖全曲库。任何一处调号/八度/临时记号算错都会被抓到。 */
console.log('\n音高回环校验（全曲库逐音）');
{
  const SA = require('../shared/strict-align.js');
  const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  let checked = 0, mismatch = [];
  for (const f of fs.readdirSync(SONGS).filter(x => x.endsWith('.json'))) {
    const song = JSON.parse(fs.readFileSync(path.join(SONGS, f), 'utf8'));
    const ir = IR.songToIR(song);
    const ki = IR.normKey(ir.meta.key);
    const tonicLetter = LETTERS.indexOf(ki.letter);
    ir.sections.forEach(sec => sec.measures.forEach(m => m.events.forEach(e => {
      if (!e.src || e.tieStop) return;                 // tie 的后半段没有原始 token
      e.pitches.forEach(p => {
        /* 由音名字母反推音级：字母序号 - 主音字母序号 + 1 */
        const deg = ((LETTERS.indexOf(p.step) - tonicLetter) % 7 + 7) % 7 + 1;
        /* 由音级 + 调 反推出这个音级的本位半音，与实际半音比对 → 临时记号 */
        const natural = (ki.pc + MAJOR[deg - 1]) % 12;
        const actual = ((LETTER_PC[p.step] + p.alter) % 12 + 12) % 12;
        const alterFromKey = ((actual - natural + 18) % 12) - 6;
        checked++;
        if (Math.abs(alterFromKey) > 1 && mismatch.length < 5) {
          mismatch.push(f + ' 音级' + deg + ' ' + p.step + p.alter + p.octave + ' 偏离调内 ' + alterFromKey + ' 个半音');
        }
      });
    })));
  }
  eq(mismatch, [], '所有音高都能反推回「音级 + 至多一个临时记号」');
  pass++; console.log('  ✓ ' + checked + ' 个音高逐一回环通过');
}

/* ── 多声部 / 四声部（《马利亚和圣婴》：合谱与分谱 + 钢琴大谱表） ── */
console.log('\n多声部 ABC 生成');
{
  const mpPath = path.join(__dirname, '..', '.agents/skills/chart-maker/references/examples/maliyahshengying.json');
  const mpSong = JSON.parse(fs.readFileSync(mpPath, 'utf8'));
  const irBb = IR.songToIR(mpSong);

  // 默认合谱（condensed short score）
  const sysList = A.irToAbcSystems(irBb);
  eq(sysList.length, 6, 'maliyahshengying 产出 6 个系统 ABC 块');
  has(sysList[0], 'T:马利亚和圣婴', '系统 1 含标题');
  has(sysList[0], '1.\u00a0在', '系统 1 含段号前缀 1.');
  has(sysList[2], '%%score {V1 V2}', '系统 3 合谱使用 {V1 V2}');
  has(sysList[2], 'clef=bass', '系统 3 T/B 使用低音谱号');
  has(sysList[3], '%%score {V1 (V2 V3)}', '系统 4 合谱将 T/B 并轨 {V1 (V2 V3)}');
  has(sysList[3], 'stem=up', '系统 4 T 设为 stem=up');
  has(sysList[3], 'stem=down', '系统 4 B 设为 stem=down');
  has(sysList[4], '%%score V1 {V2 V3}', '系统 5 合谱 S1 领唱在 {V2 V3} 上方');
  has(sysList[5], '%%score V1 {V2 (V3 V4)}', '系统 6 合谱 V1 {V2 (V3 V4)}');
  has(sysList[5], '|]', '系统 6 含终止双竖线 |]');

  // 分谱模式（open）
  const openList = A.irToAbcSystems(irBb, { layout: 'open' });
  has(openList[2], '%%score [V1 V2]', '系统 3 分谱使用 [V1 V2]');
  has(openList[3], '%%score [V1 V2 V3]', '系统 4 分谱使用 [V1 V2 V3]');
  has(openList[4], '%%score V1 [V2 V3]', '系统 5 分谱使用 V1 [V2 V3]');
  has(openList[5], '%%score V1 [V2 V3 V4]', '系统 6 分谱使用 V1 [V2 V3 V4]');

  // 移调 C 调也全部合法生成
  const irC = IR.songToIR(mpSong, { key: 'C' });
  const sysC = A.irToAbcSystems(irC);
  eq(sysC.length, 6, '移调 C 调产出 6 个系统 ABC 块');
  has(sysC[0], 'K:C', '移调 C 调写明 K:C');

  // 人声 + 独立钢琴大谱表 (group: "piano")
  const vpSong = {
    origKey: 'C', timeSign: '4/4', align: 'strict', title: '合唱+钢琴',
    sections: [{ name: '', lines: [{ b: true, parts: [
      { part: 'S/A', group: 'choir', n: '1 2 3 4 |', lyric: '一二三四' },
      { part: 'T/B', group: 'choir', n: '5, 5, 1 1 |' },
      { part: 'RH', group: 'piano', n: '3/1 4/2 5/3 1/5 |' },
      { part: 'LH', group: 'piano', n: '1, 5, 1, 5, |' }
    ] }] }]
  };
  const vpAbc = A.irToAbcSystems(IR.songToIR(vpSong))[0];
  has(vpAbc, '%%score [V1 V2] {V3 V4}', '合唱+钢琴：人声方括号 + 钢琴大括号');
  has(vpAbc, 'V:V3 name="Piano" clef=treble', '钢琴上下行合并标签为 Piano');

  // 同谱表并轨歌词去重保护
  const dupLySong = {
    origKey: 'C', timeSign: '4/4', align: 'strict', title: '并轨去重',
    sections: [{ name: '', lines: [{ b: true, parts: [
      { part: 'S', group: 'choir', n: '1 2 3 4 |', lyric: '一二三四' },
      { part: 'A', group: 'choir', n: '5, 6, 7, 1 |', lyric: '一二三四' }
    ] }] }]
  };
  const dupAbc = A.irToAbcSystems(IR.songToIR(dupLySong))[0];
  eq((dupAbc.match(/^w:/gm) || []).length, 1, '同谱表两声部歌词完全相同时下声部不重复印词');
}

console.log('\n' + (fail ? '❌ ' : '✅ ') + pass + ' 通过 / ' + fail + ' 失败\n');
process.exit(fail ? 1 : 0);
