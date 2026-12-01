#!/usr/bin/env node
/* ✦ Designed & Built by YuEn © 2025–2026 ✦ */

/* tools/staff-conformance.js — 五线谱模式的「隔离契约」检查
 *
 *   node tools/staff-conformance.js
 *   （已挂进 musiclib-react-migration 的 `npm run conformance`）
 *
 * 契约原文见 musiclib-react-migration/STAFF_MODE_PLAN.md §8。
 * 这些约束是「五线谱不会破坏简谱」的保证，越界就该红。
 *
 * 本脚本只做**静态可查**的部分。三条需要浏览器的（DOM 位置、异常隔离、
 * 首屏懒加载）由 tests/staff-regression/ 的工具链与手工回归覆盖，末尾会提示。
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const ML = path.join(ROOT, 'musiclib-react-migration');
const rows = [];
let failed = 0;

function check(id, title, fn) {
  let ok = false, note = '';
  try { const r = fn(); ok = r === true || (r && r.ok); note = (r && r.note) || ''; }
  catch (e) { ok = false; note = e.message; }
  if (!ok) failed++;
  rows.push({ id, title, ok, note });
}
function read(p) { return fs.readFileSync(p, 'utf8'); }
function git(args) {
  try { return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim(); }
  catch (e) { return '__GIT_ERROR__'; }
}

/* ── 契约 1：类名隔离 ───────────────────────────────────────────────────
   五线谱产出的 DOM 一律 ml-staff-* 前缀，绝不复用简谱那套类名 ——
   现有排版机器全靠这些类名定位，撞名就会被误伤。
   例外：sw-lb-zoomable 是**显式启用**的全屏放大（2026-09-10 决策），不算越界。 */
const FORBIDDEN = ['p-chord', 'p-lyric', 'p-n', 'prev-seg', 'prev-row', 'p-slot',
  'sw-lrow', 'sw-lsec', 'sw-lline', 'sw-lb', 'strict-', 'jp-'];
const ALLOWED = ['sw-lb-zoomable'];   // 2026-09-10 决策：全屏放大显式启用

/** 只提取**真正被当成类名用**的字符串：className= / classList.add / class="..."。
    直接全文搜关键字会误报 —— staff-view.js 里的 'jp-ir.js' 是脚本文件名，不是类名。 */
function classNamesIn(src) {
  const out = new Set();
  const push = str => String(str).split(/\s+/).filter(Boolean).forEach(c => out.add(c));
  let m;
  const reAssign = /className\s*=\s*['"`]([^'"`]*)['"`]/g;
  while ((m = reAssign.exec(src))) push(m[1]);
  const reAdd = /classList\.(?:add|toggle|remove)\(([^)]*)\)/g;
  while ((m = reAdd.exec(src))) String(m[1]).match(/['"`]([^'"`]+)['"`]/g)?.forEach(q => push(q.slice(1, -1)));
  const reAttr = /class=["']([^"']*)["']/g;
  while ((m = reAttr.exec(src))) push(m[1]);
  return [...out];
}

check('C1', '类名隔离：五线谱 DOM 不复用简谱类名', () => {
  const files = [['staff-view.js', path.join(ML, 'public', 'staff-view.js')]];
  const bad = [];
  for (const [name, file] of files) {
    for (const cls of classNamesIn(read(file))) {
      if (ALLOWED.includes(cls)) continue;
      if (FORBIDDEN.some(f => cls === f || cls.startsWith(f))) bad.push(name + ':' + cls);
    }
  }
  /* musiclib.js 里只看五线谱那几行创建的类名 */
  const js = read(path.join(ML, 'public', 'musiclib.js'));
  const staffLines = js.split('\n').filter(l => /staff(Bar|Panel|Button|Simple)\s*\.className/.test(l));
  for (const line of staffLines) {
    for (const cls of classNamesIn(line)) {
      if (ALLOWED.includes(cls)) continue;
      if (FORBIDDEN.some(f => cls === f || cls.startsWith(f))) bad.push('musiclib.js:' + cls);
    }
  }
  if (bad.length) return { ok: false, note: '出现禁用类名：' + bad.join(', ') };
  return { ok: true, note: '检查了 ' + (staffLines.length + 1) + ' 处类名赋值；sw-lb-zoomable 为显式启用（放大）' };
});

/* ── 契约 2：DOM 位置 —— staffPanel 必须挂在 panel 下、panelInner 外 ────
   panelInner 是 buildExportClone 的克隆根。挂进去就会进 PNG 导出。 */
check('C2', 'DOM 位置：staffPanel 挂在 panel 下、导出克隆根之外', () => {
  const js = read(path.join(ML, 'public', 'musiclib.js'));
  if (!/panel\.append\(\s*staffBar\s*,\s*staffPanel\s*\)/.test(js))
    return { ok: false, note: '找不到 panel.append(staffBar,staffPanel)' };
  if (/panelInner\.append(Child)?\(\s*staff/.test(js))
    return { ok: false, note: 'staffPanel 被挂进了 panelInner（会进导出）' };
  return { ok: true, note: 'panel.append(staffBar,staffPanel)，未进 panelInner' };
});

/* ── 契约 3：只读 —— 转换器不得修改入参 ─────────────────────────────── */
check('C3', '只读：全曲库 deepFreeze 后转换不抛错', () => {
  const IR = require(path.join(ROOT, 'shared', 'jp-ir.js'));
  const A = require(path.join(ROOT, 'shared', 'ir-to-abc.js'));
  const dir = path.join(ROOT, 'songs');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
  const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.keys(o).forEach(k => freeze(o[k])); } return o; };
  for (const f of files) { const s = freeze(JSON.parse(read(path.join(dir, f)))); A.irToAbc(IR.songToIR(s)); }
  return { ok: true, note: files.length + ' 首全部通过' };
});

/* ── 契约 4：异常隔离 —— 转换器崩了不能带崩简谱 ─────────────────────── */
check('C4', '异常隔离：渲染失败要回落简谱', () => {
  const js = read(path.join(ML, 'public', 'musiclib.js'));
  const sv = read(path.join(ML, 'public', 'staff-view.js'));
  if (!/catch\s*\([^)]*\)\s*\{[^}]*restoreSimple/.test(js.replace(/\n/g, ' ')))
    return { ok: false, note: 'musiclib.js 的 renderStaff 没有 catch → restoreSimple' };
  if (!/catch\s*\([^)]*\)\s*\{[^}]*onError/.test(sv.replace(/\n/g, ' ')))
    return { ok: false, note: 'staff-view.js 的 render 没有 catch → onError' };
  return { ok: true, note: '两层都有 catch 回落' };
});

/* ── 契约 5：懒加载 —— abcjs 只能在切到五线谱时才拉 ─────────────────── */
check('C5', '懒加载：abcjs 只在懒加载函数里被引用', () => {
  const js = read(path.join(ML, 'public', 'musiclib.js'));
  if (/<script[^>]*abcjs/i.test(js) || /import\s+.*abcjs/i.test(js))
    return { ok: false, note: 'musiclib.js 里有 abcjs 的静态引用' };
  const html = read(path.join(ML, 'index.html'));
  if (/abcjs/i.test(html)) return { ok: false, note: 'index.html 里静态引用了 abcjs' };
  const sv = read(path.join(ML, 'public', 'staff-view.js'));
  if (!/script\(base,\s*'abcjs-basic-min\.js'/.test(sv))
    return { ok: false, note: 'staff-view.js 里找不到 abcjs 的懒加载调用' };
  return { ok: true, note: '仅 staff-view.js 内按需注入' };
});

/* ── 契约 6：不改既有共享块 ─────────────────────────────────────────── */
const SHARED_LOCKED = ['shared/strict-align.js', 'shared/lyric-hl.js', 'shared/score-ink.js',
  'shared/score-zoom.js', 'shared/chord-engine.js', 'shared/chord-fit.js', 'shared/chord-style.js'];
check('C6', '不改既有共享块（strict-align / lyric-hl / score-ink …）', () => {
  const out = git(['diff', '--name-only', 'HEAD', '--'].concat(SHARED_LOCKED));
  if (out === '__GIT_ERROR__') return { ok: false, note: 'git 不可用' };
  if (out) return { ok: false, note: '被改动：' + out.split('\n').join(', ') };
  return { ok: true, note: SHARED_LOCKED.length + ' 个文件均未改动' };
});

/* ── 契约 7：不改歌曲数据 ───────────────────────────────────────────── */
check('C7', '不改 songs/（五线谱是只读视图）', () => {
  const out = git(['diff', '--name-only', 'HEAD', '--', 'songs']);
  if (out === '__GIT_ERROR__') return { ok: false, note: 'git 不可用' };
  if (out) return { ok: false, note: '被改动：' + out.split('\n').slice(0, 5).join(', ') };
  return { ok: true, note: '已跟踪的歌曲文件均未改动' };
});

/* ── 契约 8：public/ 里的转换器副本必须与 shared/ 权威版一致 ────────────
   musiclib 是**独立仓库、独立部署**，CI 上只克隆它自己，`../shared` 不存在
   （2026-09-10 线上构建就是这么挂的）。所以 public/ 里存了一份可部署的副本。
   有副本就有分家风险 —— 这条盯住它。
   本地构建/开发时 vite 的 staffAssets 插件会自动从 ../shared 刷新 public/，
   所以正常情况下不会红；红了说明有人只改了一边。 */
check('C8', 'public/ 的转换器副本与 shared/ 权威版一致', () => {
  const files = ['jp-ir.js', 'ir-to-abc.js'];
  const bad = [];
  for (const f of files) {
    const src = path.join(ROOT, 'shared', f);
    const cp = path.join(ML, 'public', f);
    if (!fs.existsSync(cp)) { bad.push(f + '（public/ 里缺失，CI 会挂）'); continue; }
    if (!fs.existsSync(src)) continue;                 // 只有 musiclib 仓库时跳过
    if (fs.readFileSync(src).compare(fs.readFileSync(cp)) !== 0)
      bad.push(f + '（与 shared/ 不一致，跑一次 npm run build 会自动刷新）');
  }
  if (bad.length) return { ok: false, note: bad.join('；') };
  return { ok: true, note: files.length + ' 个副本均与权威版一致' };
});

/* ── 输出 ───────────────────────────────────────────────────────────── */
console.log('');
console.log('  五线谱隔离契约（STAFF_MODE_PLAN.md §8）');
console.log('  ' + '─'.repeat(64));
rows.forEach(r => {
  console.log('  ' + (r.ok ? '✅' : '❌') + ' ' + r.id + ' ' + r.title);
  if (r.note) console.log('        ' + r.note);
});
console.log('');
if (failed) console.log('❌ ' + failed + ' / ' + rows.length + ' 条契约未通过');
else console.log('✅ ' + rows.length + ' 条契约全部通过');
console.log('');
console.log('  以下三条需要浏览器，由 tests/staff-regression/ 与手工回归覆盖：');
console.log('    · 简谱 PNG 导出逐像素一致        compare.cjs baseline <new>');
console.log('    · 切换 10 次后简谱排版不变        STAFF_TOGGLE_CYCLES=10 capture.cjs');
console.log('    · 首屏不请求 abcjs                干净 tab 上 window.ABCJS === undefined');
console.log('');
process.exit(failed ? 1 : 0);
