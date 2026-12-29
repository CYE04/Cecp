/* ═══════════ CECP-CHORAL-LAYOUT v1 BEGIN ═══════════
   共享模块：多声部 / 四声部（SATB）简谱网格排版 + 弧线 / 连梁 / 括弧渲染。
   本块在以下文件中逐字节相同（权威版本 = shared/choral-layout.js）：
     musiclib-react-migration/public/musiclib.js / youth-engine.js / musictool/musictool.js
   修改流程：先改 shared/choral-layout.js，再同步三处，跑 tools/choral-conformance.js 校验。
   硬性约束：本块位于 musictool.js jianpuHTML 模板字符串内，严禁出现反斜杠、反引号及美元大括号！
   全部转义用 String.fromCharCode 或字符遍历。 */
var CHORAL_TICK_Q = 240;

function choralIsMultiPartLine(line) {
  return !!(line && !Array.isArray(line) && Array.isArray(line.parts) && line.parts.length > 0);
}

function choralVisibleParts(line) {
  if (!choralIsMultiPartLine(line)) return [];
  var all = line.parts, voc = [], i;
  for (i = 0; i < all.length; i++) {
    if (all[i] && all[i].group !== 'piano') voc.push(all[i]);
  }
  return voc.length ? voc : all.slice();
}

function choralPartSegs(part) {
  if (!part || typeof part !== 'object') return [];
  if (Array.isArray(part.segs)) return part.segs;
  return [part];
}

function choralLineLyricSegs(line) {
  if (!line) return [];
  if (Array.isArray(line)) return line;
  if (choralIsMultiPartLine(line)) {
    var vParts = choralVisibleParts(line), out = [], i, j, ps;
    for (i = 0; i < vParts.length; i++) {
      ps = choralPartSegs(vParts[i]);
      for (j = 0; j < ps.length; j++) out.push(ps[j]);
    }
    return out;
  }
  return Array.isArray(line.line) ? line.line : [];
}

function choralPlainLen(str) {
  var s = String(str || ''), n = 0, i, ch;
  for (i = 0; i < s.length; i++) {
    ch = s.charAt(i);
    if (ch !== '@' && ch !== ' ' && ch !== String.fromCharCode(9) && ch !== String.fromCharCode(160) && ch !== String.fromCharCode(0x3164) && ch !== String.fromCharCode(0x3000)) n++;
  }
  return n;
}

function choralPrimaryLyricSegs(line) {
  if (!choralIsMultiPartLine(line)) return choralLineLyricSegs(line);
  var vParts = choralVisibleParts(line);
  var best = null, bestScore = -1, i, j, p, segs, score, keys, k;
  for (i = 0; i < vParts.length; i++) {
    p = vParts[i];
    segs = choralPartSegs(p);
    score = 0;
    for (j = 0; j < segs.length; j++) {
      keys = Object.keys(segs[j] || {});
      for (k = 0; k < keys.length; k++) {
        if (keys[k] === 'lyric' || keys[k].indexOf('lyric') === 0) score += choralPlainLen(segs[j][keys[k]]);
      }
    }
    if (p && p.group !== 'solo' && score > 0) score += 0.5;
    if (score > bestScore) { bestScore = score; best = segs; }
  }
  return best || choralPartSegs(vParts[0]);
}

function choralStripGrace(tok) {
  var s = String(tok || '').trim();
  if (s.charAt(0) === '{') {
    var end = s.indexOf('}');
    if (end > 1) s = s.slice(end + 1).trim();
  }
  return s;
}

function choralStripCueParens(tok) {
  var s = String(tok || '').trim();
  if (s.length >= 3 && s.charAt(0) === '(' && s.charAt(s.length - 1) === ')') return s.slice(1, -1);
  return s;
}

function choralSingleAtomTicks(atom) {
  var t = choralStripCueParens(choralStripGrace(atom));
  if (!t) return CHORAL_TICK_Q;
  if (t === '-') return CHORAL_TICK_Q;
  if (t === 'sp' || t === 'sp_' || t === 'sp__' || t === 'sp___') return 0;
  if (t.slice(-1) === '^') t = t.slice(0, -1);
  var u = 0;
  if (t.slice(-3) === '___') { u = 3; t = t.slice(0, -3); }
  else if (t.slice(-2) === '__') { u = 2; t = t.slice(0, -2); }
  else if (t.slice(-1) === '_') { u = 1; t = t.slice(0, -1); }
  var midDot = String.fromCharCode(0x00B7);
  var dotted = t.indexOf(midDot) >= 0;
  var ticks = CHORAL_TICK_Q >> u;
  if (dotted) ticks = Math.round(ticks * 1.5);
  return ticks;
}

function choralSlotTicks(tok) {
  var raw = String(tok || '').split(String.fromCharCode(0xFF0F)).join('/');
  var slash = raw.indexOf('/');
  if (slash >= 0 && slash === raw.lastIndexOf('/')) {
    var top = raw.slice(0, slash).trim();
    var bot = raw.slice(slash + 1).trim();
    if (bot && bot !== 'sp' && bot !== 'sp_' && bot !== 'sp__' && bot !== 'sp___') return choralSingleAtomTicks(bot);
    if (top && top !== 'sp' && top !== 'sp_' && top !== 'sp__' && top !== 'sp___') return choralSingleAtomTicks(top);
    return 0;
  }
  return choralSingleAtomTicks(raw);
}

function choralSplitBarNav(tk) {
  var BARS = { '|': 1, '||': 1, '||/': 1, '|]': 1, '|:': 1, ':|': 1, '|:|': 1 };
  var t = String(tk || '');
  if (BARS[t]) return { bar: t, nav: null };
  var NAVS = ['fine', 'dc', 'ds', 'coda', 'segno'];
  var i, n, pre;
  for (i = 0; i < NAVS.length; i++) {
    n = NAVS[i];
    if (t.length >= n.length && t.slice(-n.length).toLowerCase() === n) {
      pre = t.slice(0, t.length - n.length);
      if (pre === '' || BARS[pre]) return { bar: pre || null, nav: n };
      if (pre === '*') return { bar: null, nav: n };
    }
  }
  return { bar: null, nav: null };
}

function choralExtractInlineTs(tk) {
  var s = String(tk || '').trim();
  if (s.charAt(0) !== '[' || s.charAt(s.length - 1) !== ']') return '';
  var inner = s.slice(1, -1), colon = inner.indexOf(':');
  if (colon < 0) return '';
  var prefix = inner.slice(0, colon).toLowerCase();
  if (prefix !== 'ts' && prefix !== 'timesign' && prefix !== 'meter') return '';
  var val = inner.slice(colon + 1).split(String.fromCharCode(0xFF0F)).join('/').split(' ').join('');
  var parts = val.split('/');
  if (parts.length !== 2) return '';
  var a = parseInt(parts[0], 10), b = parseInt(parts[1], 10);
  if (!(a > 0 && b > 0)) return '';
  return a + '/' + b;
}

function choralParseTieSpan(tk) {
  var s = String(tk || '');
  if (!s || s.charAt(0) !== '~') return 0;
  if (s.length === 1) return 1;
  var allTilde = true, i;
  for (i = 0; i < s.length; i++) { if (s.charAt(i) !== '~') { allTilde = false; break; } }
  if (allTilde) return s.length;
  var n = parseInt(s.slice(1), 10);
  return (n > 0 && String(n) === s.slice(1)) ? n : 0;
}

function choralDefaultTokenizeN(nStr) {
  var s = String(nStr || ''), clean = [], buf = '', i, c;
  for (i = 0; i < s.length; i++) {
    c = s.charCodeAt(i);
    if (c === 32 || c === 9 || c === 10 || c === 13 || c === 0x3000) {
      if (buf) { clean.push(buf); buf = ''; }
    } else {
      buf += s.charAt(i);
    }
  }
  if (buf) clean.push(buf);
  var toks = [];
  i = 0;
  while (i < clean.length) {
    if (i + 2 < clean.length && (clean[i + 1] === '/' || clean[i + 1] === String.fromCharCode(0xFF0F)) && choralDefaultIsDualAtom(clean[i]) && choralDefaultIsDualAtom(clean[i + 2])) {
      toks.push(clean[i] + '/' + clean[i + 2]);
      i += 3;
      continue;
    }
    toks.push(clean[i]);
    i++;
  }
  return toks;
}

function choralDefaultIsDualAtom(tk) {
  if (!tk || tk === '/' || tk === String.fromCharCode(0xFF0F) || tk === '!' || tk.charAt(0) === '~' || tk.charAt(0) === '*') return false;
  if (tk === '(' || tk === ')' || tk === '([' || tk === '])' || tk === '}' || tk === '[v1' || tk === '[v2' || tk === ']v') return false;
  if (choralSplitBarNav(tk).bar || choralSplitBarNav(tk).nav) return false;
  if (tk === '{3' || tk === '{5') return false;
  if (choralExtractInlineTs(tk)) return false;
  if (tk.slice(0, 3) === '[v:' && tk.slice(-1) === ']') return false;
  return true;
}

function choralParsePartMeasures(partObj, ctx) {
  ctx = ctx || {};
  var tokFn = ctx.tokenizeN || (typeof CecpStrictAlign !== 'undefined' && CecpStrictAlign.tokenizeN) || choralDefaultTokenizeN;
  var atomFn = ctx.isDualAtom || (typeof CecpStrictAlign !== 'undefined' && CecpStrictAlign.isDualAtom) || choralDefaultIsDualAtom;
  var alignFn = ctx.alignRow || (typeof CecpStrictAlign !== 'undefined' && CecpStrictAlign.alignRow);
  var lyRowsFn = ctx.songLyricRows || function (seg) {
    var keys = [], i, out = [];
    if (seg && seg.lyric !== undefined) keys.push('lyric');
    for (i = 2; i <= 12; i++) { if (seg && seg['lyric' + i] !== undefined) keys.push('lyric' + i); }
    for (i = 0; i < keys.length; i++) out.push(seg[keys[i]] == null ? '' : String(seg[keys[i]]));
    return out;
  };
  var segs = choralPartSegs(partObj);
  var measures = [];
  var cur = { openBar: null, closeBar: null, items: [], totalTicks: 0 };
  var offset = 0, tupNum = 1, tupDen = 1;
  var pendingSlurOpen = 0, pendingCrossOpen = 0, pendingTupletN = 0, pendingTieClose = 0, pendingTs = null;
  var globalNoteSlots = [], slurStack = [], tieStack = [], tupletStack = [];
  var slurGroups = [], tieGroups = [], tupletGroups = [], danglingOpens = [];
  var lastItem = null, maxLyrics = 0;

  function pushMeasure(closeBarTok, nextOpenBar) {
    cur.closeBar = closeBarTok || null;
    cur.totalTicks = offset;
    measures.push(cur);
    cur = { openBar: nextOpenBar || null, closeBar: null, items: [], totalTicks: 0 };
    offset = 0;
  }

  for (var si = 0; si < segs.length; si++) {
    var seg = segs[si];
    if (!seg || typeof seg !== 'object' || typeof seg.label === 'string') continue;
    var nStr = String(seg.n || '');
    var toks = tokFn(nStr);
    var lyFields = lyRowsFn(seg);
    if (lyFields.length > maxLyrics) maxLyrics = lyFields.length;
    var aligned = alignFn ? alignFn(nStr, seg.chord || '', lyFields) : { chords: [], lyrics: [] };
    var slotIdx = 0;

    for (var ti = 0; ti < toks.length; ti++) {
      var tk = toks[ti];
      if (tk === '!') {
        if (lastItem) lastItem.bb = true;
        continue;
      }
      if (tk.charAt(0) === '*') {
        if (lastItem) lastItem.noteNav = tk.slice(1).toLowerCase();
        continue;
      }
      if (atomFn(tk)) {
        var rawTicks = choralSlotTicks(tk);
        var ticks = (tupDen === 1) ? rawTicks : Math.round(rawTicks * tupNum / tupDen);
        var isSp = (tk === 'sp' || tk === 'sp_' || tk === 'sp__' || tk === 'sp___');
        var lys = [];
        for (var lj = 0; lj < (aligned.lyrics ? aligned.lyrics.length : 0); lj++) {
          lys.push(aligned.lyrics[lj][slotIdx] == null ? null : aligned.lyrics[lj][slotIdx]);
        }
        var chVal = (aligned.chords && aligned.chords[slotIdx]) || null;
        var noteGlobalIdx = globalNoteSlots.length;
        var item = {
          kind: 'slot',
          tok: tk,
          isSp: isSp,
          offset: offset,
          ticks: ticks,
          chord: chVal,
          lyrics: lys,
          inlineTs: pendingTs,
          bb: false,
          noteNav: null,
          noteGlobalIdx: isSp ? -1 : noteGlobalIdx,
          slurOpen: pendingSlurOpen + pendingCrossOpen,
          slurClose: 0,
          tieOpen: 0,
          tieClose: 0,
          tupletOpen: pendingTupletN,
          tupletClose: false,
          segIdx: si
        };
        pendingTs = null;
        if (!isSp) {
          globalNoteSlots.push(item);
          for (var k = 0; k < pendingSlurOpen; k++) slurStack.push({ idx: noteGlobalIdx, cross: false });
          for (var k2 = 0; k2 < pendingCrossOpen; k2++) slurStack.push({ idx: noteGlobalIdx, cross: true });
          pendingSlurOpen = 0;
          pendingCrossOpen = 0;
          for (var tc = 0; tc < pendingTieClose; tc++) {
            if (tieStack.length) {
              var tsIdx = tieStack.pop();
              tieGroups.push({ s: tsIdx, e: noteGlobalIdx, tie: 1 });
              item.tieClose++;
            }
          }
          pendingTieClose = 0;
          if (pendingTupletN) {
            tupletStack.push({ idx: noteGlobalIdx, n: pendingTupletN });
            pendingTupletN = 0;
          }
        }
        cur.items.push(item);
        lastItem = item;
        offset += ticks;
        slotIdx++;
        continue;
      }
      var its = choralExtractInlineTs(tk);
      if (its) { pendingTs = its; continue; }
      if (tk === '(') { pendingSlurOpen++; continue; }
      if (tk === '([') { pendingCrossOpen++; continue; }
      if (tk === ')' || tk === '])') {
        if (lastItem && !lastItem.isSp && slurStack.length) {
          var so = slurStack.pop();
          slurGroups.push({ s: so.idx, e: lastItem.noteGlobalIdx });
          lastItem.slurClose++;
        }
        continue;
      }
      if (tk === '{3' || tk === '{5') {
        var tn = parseInt(tk.slice(1), 10);
        pendingTupletN = tn;
        tupNum = (tn === 3) ? 2 : 4;
        tupDen = tn;
        continue;
      }
      if (tk === '}') {
        if (lastItem && !lastItem.isSp && tupletStack.length) {
          var tup = tupletStack.pop();
          tupletGroups.push({ s: tup.idx, e: lastItem.noteGlobalIdx, n: tup.n });
          lastItem.tupletClose = true;
        }
        tupNum = 1; tupDen = 1;
        continue;
      }
      if (tk.charAt(0) === '~') {
        var span = choralParseTieSpan(tk) || 1;
        var tieStartIdx = globalNoteSlots.length - span;
        if (tieStartIdx >= 0 && globalNoteSlots[tieStartIdx]) {
          globalNoteSlots[tieStartIdx].tieOpen++;
          tieStack.push(tieStartIdx);
          pendingTieClose++;
        }
        continue;
      }
      var bn = choralSplitBarNav(tk);
      if (bn.bar || bn.nav) {
        if (tk === '|:' && cur.items.length === 0 && !cur.openBar) {
          cur.openBar = tk;
        } else if (cur.items.length === 0 && !cur.openBar && measures.length === 0) {
          cur.openBar = tk;
        } else if (cur.items.length > 0 || cur.openBar) {
          pushMeasure(tk, tk === '|:|' ? '|:' : null);
        }
        continue;
      }
    }
  }
  if (cur.items.length > 0 || cur.openBar) pushMeasure(null, null);
  while (slurStack.length) danglingOpens.push({ s: slurStack.pop().idx });
  while (tieStack.length) danglingOpens.push({ s: tieStack.pop(), tie: 1 });
  return {
    measures: measures,
    slots: globalNoteSlots,
    slurGroups: slurGroups,
    tieGroups: tieGroups,
    tupletGroups: tupletGroups,
    danglingOpens: danglingOpens,
    maxLyrics: maxLyrics
  };
}

function choralComputeMeasureGrid(parsedParts) {
  var nParts = parsedParts.length;
  var maxM = 0, pi, mi;
  for (pi = 0; pi < nParts; pi++) {
    if (parsedParts[pi].measures.length > maxM) maxM = parsedParts[pi].measures.length;
  }
  var columns = [];
  var mismatches = [];
  var countMismatch = false;
  for (pi = 1; pi < nParts; pi++) {
    if (parsedParts[pi].measures.length !== parsedParts[0].measures.length) { countMismatch = true; break; }
  }

  for (mi = 0; mi < maxM; mi++) {
    var openBar = null, closeBar = null, inlineTs = null;
    var barBeats = [], maxTicks = 0;
    for (pi = 0; pi < nParts; pi++) {
      var m = parsedParts[pi].measures[mi];
      if (!m) { barBeats.push(null); continue; }
      if (!openBar && m.openBar) openBar = m.openBar;
      if (!closeBar && m.closeBar) closeBar = m.closeBar;
      for (var ii = 0; ii < m.items.length; ii++) {
        if (!inlineTs && m.items[ii].inlineTs) inlineTs = m.items[ii].inlineTs;
      }
      if (m.totalTicks > maxTicks) maxTicks = m.totalTicks;
      barBeats.push(m.totalTicks);
    }
    var refT = barBeats[0];
    for (pi = 1; pi < nParts; pi++) {
      if (barBeats[pi] == null || refT == null || Math.abs(barBeats[pi] - refT) > 4) {
        mismatches.push({ measureIdx: mi, ticks: barBeats.slice() });
        break;
      }
    }
    if (openBar) {
      var prevIsSameBar = columns.length > 0 && columns[columns.length - 1].kind === 'bar' && columns[columns.length - 1].barTok === openBar;
      if (!prevIsSameBar) columns.push({ kind: 'bar', measureIdx: mi, barTok: openBar });
    }
    if (inlineTs) columns.push({ kind: 'ts', measureIdx: mi, ts: inlineTs });

    var offsetMap = {}, offsets = [];
    for (pi = 0; pi < nParts; pi++) {
      var pm = parsedParts[pi].measures[mi];
      if (!pm) continue;
      for (var j = 0; j < pm.items.length; j++) {
        var off = pm.items[j].offset;
        if (!offsetMap[off]) { offsetMap[off] = true; offsets.push(off); }
      }
    }
    offsets.sort(function (a, b) { return a - b; });
    for (var oi = 0; oi < offsets.length; oi++) {
      var oVal = offsets[oi];
      var nextOff = (oi + 1 < offsets.length) ? offsets[oi + 1] : (maxTicks > oVal ? maxTicks : (oVal + CHORAL_TICK_Q));
      var spanTicks = Math.max(30, nextOff - oVal);
      var weight = Math.max(8, Math.round(Math.sqrt(spanTicks / 30) * 6));
      columns.push({ kind: 'slot', measureIdx: mi, offset: oVal, ticks: spanTicks, weight: weight });
    }
    if (closeBar) columns.push({ kind: 'bar', measureIdx: mi, barTok: closeBar });
  }
  return {
    columns: columns,
    measureCount: maxM,
    countMismatch: countMismatch,
    mismatches: mismatches,
    ok: !countMismatch && mismatches.length === 0
  };
}

function choralFormatPartLabel(label) {
  var wrap = document.createElement('span');
  wrap.className = 'ch-part-lbl';
  var raw = String(label || '').trim();
  if (!raw) return wrap;
  var slash = raw.indexOf('/');
  if (slash > 0 && slash < raw.length - 1) {
    wrap.className += ' is-stacked';
    var top = document.createElement('span');
    top.className = 'ch-part-line';
    top.textContent = raw.slice(0, slash);
    var bot = document.createElement('span');
    bot.className = 'ch-part-line';
    bot.textContent = raw.slice(slash + 1);
    wrap.appendChild(top);
    wrap.appendChild(bot);
    return wrap;
  }
  var lastCh = raw.charAt(raw.length - 1);
  if (raw.length >= 2 && lastCh >= '0' && lastCh <= '9') {
    var main = document.createElement('span');
    main.textContent = raw.slice(0, -1);
    var sub = document.createElement('sub');
    sub.className = 'ch-part-sub';
    sub.textContent = lastCh;
    wrap.appendChild(main);
    wrap.appendChild(sub);
    return wrap;
  }
  wrap.textContent = raw;
  return wrap;
}

function choralEnsureCss() {
  if (typeof document === 'undefined' || document.getElementById('cecp-choral-css')) return;
  var s = document.createElement('style');
  s.id = 'cecp-choral-css';
  s.textContent = [
    '#music-library .sw-choral-row,.sw-choral-row{display:flex;flex-direction:column;align-items:stretch;width:100%;overflow:visible;margin-bottom:8px;position:relative;padding-top:2px;padding-bottom:0;}',
    '#music-library .choral-grid,.choral-grid{display:grid;position:relative;align-items:end;width:max-content;min-width:100%;box-sizing:border-box;overflow:visible;}',
    '#music-library .ch-gutter-cell,.ch-gutter-cell{grid-column:1;display:flex;align-items:center;justify-content:flex-end;padding-right:5px;padding-left:10px;min-height:100%;box-sizing:border-box;position:relative;z-index:2;user-select:none;}',
    '#music-library .ch-part-lbl,.ch-part-lbl{display:inline-flex;align-items:baseline;justify-content:flex-end;font-family:"Space Mono","DM Mono",monospace;font-size:12px;font-weight:700;line-height:1;letter-spacing:-0.02em;color:currentColor;opacity:0.88;}',
    '#music-library .ch-part-lbl.is-stacked,.ch-part-lbl.is-stacked{flex-direction:column;align-items:center;justify-content:center;font-size:10.5px;line-height:1.05;gap:1px;}',
    '#music-library .ch-part-sub,.ch-part-sub{font-size:9px;line-height:0;vertical-align:sub;margin-left:0.5px;}',
    '#music-library .ch-bar-no,.ch-bar-no{position:absolute;top:-14px;left:2px;font-family:"Space Mono","DM Mono",monospace;font-size:10px;font-weight:600;line-height:1;color:currentColor;opacity:0.58;pointer-events:none;white-space:nowrap;}',
    '#music-library .ch-note-cell,.ch-note-cell{display:flex;align-items:flex-end;justify-content:center;position:relative;padding:0 1px;box-sizing:border-box;}',
    '#music-library .ch-note-cell.has-aug,.ch-note-cell.has-aug{padding-right:6px;}',
    '#music-library .sw-choral-row .jp-num,.sw-choral-row .jp-num{font-size:20px;}',
    '#music-library .sw-choral-row .jp-plain-top,.sw-choral-row .jp-plain-top{height:6px;}',
    '#music-library .sw-choral-row .jp-plain-bot,.sw-choral-row .jp-plain-bot{height:9px;}',
    '#music-library .sw-choral-row .jp-dot-top,.sw-choral-row .jp-dot-top{height:6px;top:-1px;}',
    '#music-library .sw-choral-row .jp-dot-bot,.sw-choral-row .jp-dot-bot{height:6px;}',
    '#music-library .sw-choral-row .jp-lines-wrap,.sw-choral-row .jp-lines-wrap{padding-bottom:3px;}',
    '#music-library .sw-choral-row .jp-num-row,.sw-choral-row .jp-num-row{padding-bottom:2px;}',
    '#music-library .sw-choral-row .jp-wrap .jp-dot-bot,.sw-choral-row .jp-wrap .jp-dot-bot{top:-7.5px;}',
    '#music-library .sw-choral-row .jp-wrap:has(.jp-u1-line) .jp-dot-bot,.sw-choral-row .jp-wrap:has(.jp-u1-line) .jp-dot-bot{top:-0.5px;}',
    '#music-library .sw-choral-row .jp-wrap:has(.jp-u2-line) .jp-dot-bot,.sw-choral-row .jp-wrap:has(.jp-u2-line) .jp-dot-bot{top:2px;}',
    '#music-library .sw-choral-row .jp-wrap:has(.jp-u3-line) .jp-dot-bot,.sw-choral-row .jp-wrap:has(.jp-u3-line) .jp-dot-bot{top:5px;}',
    '#music-library .ch-chord-cell,.ch-chord-cell{display:flex;align-items:flex-end;justify-content:center;font-size:13.5px;min-height:13px;padding:0 1px;white-space:nowrap;overflow:visible;}',
    '#music-library .ch-chord-cell .chord-chip,.ch-chord-cell .chord-chip{font-size:0.86em;}',
    '#music-library .ch-ly-cell,.ch-ly-cell{display:flex;align-items:flex-start;justify-content:center;text-align:center;min-height:0 !important;padding:0 1px 1px;line-height:1.12;white-space:nowrap;}',
    '#music-library .ch-ly-cell.has-punct,.ch-ly-cell.has-punct{padding-right:6px;}',
    '#music-library .ch-ly-cell .p-punct,.ch-ly-cell .p-punct{display:inline-block;width:0;overflow:visible;white-space:pre;pointer-events:none;}',
    '#music-library .ch-ly-prefix,.ch-ly-prefix{grid-column:1;display:flex;align-items:flex-start;justify-content:flex-end;padding:0 5px 1px 10px;line-height:1.12;font-family:"Noto Serif SC",serif;font-size:15px;font-weight:600;white-space:nowrap;user-select:none;opacity:0.85;}',
    '#music-library .ch-part-gap,.ch-part-gap{padding-bottom:3px;}',
    '#music-library .ch-part-gap-solo,.ch-part-gap-solo{padding-bottom:5px;}',
    '#music-library .ch-bar-span,.ch-bar-span{display:flex;align-items:stretch;justify-content:center;align-self:stretch;position:relative;z-index:2;padding:0 1px;box-sizing:border-box;pointer-events:none;}',
    '#music-library .ch-bar-inner,.ch-bar-inner{display:inline-flex;align-items:stretch;height:100%;position:relative;}',
    '#music-library .ch-bar-line,.ch-bar-line{display:block;height:100%;background:currentColor;flex-shrink:0;}',
    '#music-library .ch-bar-gap,.ch-bar-gap{display:block;flex-shrink:0;}',
    '#music-library .ch-bar-dots-col,.ch-bar-dots-col{position:relative;width:5px;flex-shrink:0;height:100%;}',
    '#music-library .ch-bar-dot,.ch-bar-dot{position:absolute;left:1px;width:3px;height:3px;border-radius:50%;background:currentColor;}',
    '#music-library .ch-ts-cell,.ch-ts-cell{display:flex;align-items:center;justify-content:center;padding:0 3px;}',
    '#music-library .ch-bracket-svg,.ch-bracket-svg{position:absolute;left:0;top:0;width:14px;height:100%;overflow:visible;pointer-events:none;z-index:3;color:currentColor;}',
    '#music-library .ch-arc-layer,.ch-arc-layer{position:absolute;left:0;top:0;width:0;height:0;overflow:visible;pointer-events:none;z-index:4;color:currentColor;}',
    '#music-library .ch-prefix-col,.ch-prefix-col{display:inline-flex;flex-direction:column;align-items:flex-end;flex-shrink:0;margin-right:6px;padding-left:2px;position:relative;}',
    '#music-library .ch-prefix-chord,.ch-prefix-chord{min-height:15px;visibility:hidden;}',
    '#music-library .ch-prefix-n,.ch-prefix-n{height:var(--row-note-height,0px);min-height:42px;position:relative;width:100%;}',
    '#music-library .ch-prefix-ly,.ch-prefix-ly{white-space:nowrap;display:flex;align-items:center;justify-content:flex-end;font-family:"Noto Serif SC",serif;font-size:15px;font-weight:600;line-height:1.2;text-align:right;min-height:var(--row-lyric-height,0px);}',
    '#music-library .ch-suffix-col,.ch-suffix-col{display:inline-flex;flex-direction:column;align-items:flex-start;flex-shrink:0;margin-left:8px;}',
    '#music-library .ch-suffix-ly,.ch-suffix-ly{white-space:nowrap;display:flex;align-items:center;font-family:"Noto Serif SC",serif;font-size:14px;font-weight:500;line-height:1.2;min-height:var(--row-lyric-height,0px);opacity:0.88;}',
    '#music-library .jp-dual-bot .jp-lines-wrap,#music-library .jp-dual-bot .jp-num-row,#music-library .jp-dual-bot .jp-num,.jp-dual-bot .jp-lines-wrap,.jp-dual-bot .jp-num-row,.jp-dual-bot .jp-num{width:auto;min-width:1em;white-space:nowrap;}',
    '#music-library .sw-choral-row .jp-fermata,.sw-choral-row .jp-fermata{padding-top:13px;}',
    '#music-library .sw-choral-row .jp-fermata-svg,.sw-choral-row .jp-fermata-svg{top:1px;left:50%;margin-left:-8px;width:16px;height:10px;display:block;pointer-events:none;overflow:visible;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row,.sw-page .sw-lb.sw-a4-tight .sw-choral-row{margin-bottom:4px;padding-top:0;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .ch-part-gap,.sw-page .sw-lb.sw-a4-tight .ch-part-gap{padding-bottom:2px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .ch-part-gap-solo,.sw-page .sw-lb.sw-a4-tight .ch-part-gap-solo{padding-bottom:3px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .ch-chord-cell,.sw-page .sw-lb.sw-a4-tight .ch-chord-cell{min-height:11px;line-height:1.02;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .ch-ly-cell,.sw-page .sw-lb.sw-a4-tight .ch-ly-cell{line-height:1.06;padding-bottom:0;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .ch-ly-prefix,.sw-page .sw-lb.sw-a4-tight .ch-ly-prefix{line-height:1.06;padding-bottom:0;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-hdot .jp-dot-top,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-hdot .jp-dot-top{height:1px;top:0;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-hdot .jp-plain-top,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-hdot .jp-plain-top{height:1px !important;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-note-cell:not(.ch-no-hdot) .jp-dot-top,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-note-cell:not(.ch-no-hdot) .jp-dot-top{height:6px;top:0;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-note-cell:not(.ch-no-hdot) .jp-plain-top,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-note-cell:not(.ch-no-hdot) .jp-plain-top{height:6px !important;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-hdot .jp-fermata,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-hdot .jp-fermata{padding-top:12px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-beam.ch-no-ldot .jp-num-row,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-beam.ch-no-ldot .jp-num-row{padding-bottom:1px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-beam.ch-no-ldot .jp-lines-wrap,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-beam.ch-no-ldot .jp-lines-wrap{padding-bottom:1px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-beam.ch-no-ldot .jp-dot-bot,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-beam.ch-no-ldot .jp-dot-bot{height:1px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-beam.ch-no-ldot .jp-plain-bot,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-beam.ch-no-ldot .jp-plain-bot{height:2px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-beam.ch-ldot1 .jp-num-row,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-beam.ch-ldot1 .jp-num-row{padding-bottom:1px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-beam.ch-ldot1 .jp-lines-wrap,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-beam.ch-ldot1 .jp-lines-wrap{padding-bottom:2px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-beam.ch-ldot1 .jp-wrap .jp-dot-bot,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-beam.ch-ldot1 .jp-wrap .jp-dot-bot{height:3px;top:-4.5px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-beam.ch-ldot1 .jp-plain-bot,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-no-beam.ch-ldot1 .jp-plain-bot{height:4px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-no-ldot .jp-num-row,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-no-ldot .jp-num-row{padding-bottom:1px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-no-ldot .jp-lines-wrap,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-no-ldot .jp-lines-wrap{padding-bottom:2px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-no-ldot .jp-u1-line,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-no-ldot .jp-u1-line{bottom:1px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-no-ldot .jp-dot-bot,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-no-ldot .jp-dot-bot{height:1px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-no-ldot .jp-plain-bot,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-no-ldot .jp-plain-bot{height:3px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-ldot1 .jp-num-row,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-ldot1 .jp-num-row{padding-bottom:1px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-ldot1 .jp-lines-wrap,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-ldot1 .jp-lines-wrap{padding-bottom:3px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-ldot1 .jp-u1-line,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-ldot1 .jp-u1-line{bottom:1.5px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-ldot1 .jp-wrap:has(.jp-u1-line) .jp-dot-bot,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-ldot1 .jp-wrap:has(.jp-u1-line) .jp-dot-bot{height:4px;top:0.5px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-ldot1 .jp-wrap:not(:has(.jp-u1-line)) .jp-dot-bot,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-ldot1 .jp-wrap:not(:has(.jp-u1-line)) .jp-dot-bot{height:4px;top:-5px;}',
    '#music-library .sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-ldot1 .jp-plain-bot,.sw-page .sw-lb.sw-a4-tight .sw-choral-row .ch-u1-only.ch-ldot1 .jp-plain-bot{height:6px;}'
  ].join('');
  (document.head || document.documentElement).appendChild(s);
}

function choralBuildLyricPrefixCol(prefixes, showChord, nLy, bold) {
  choralEnsureCss();
  var NB = String.fromCharCode(160);
  var col = document.createElement('div');
  col.className = 'ch-prefix-col';
  if (showChord) {
    var ch = document.createElement('div');
    ch.className = 'ch-prefix-chord';
    ch.textContent = NB;
    col.appendChild(ch);
  }
  var nBox = document.createElement('div');
  nBox.className = 'ch-prefix-n';
  col.appendChild(nBox);
  var count = Math.max(nLy || 0, prefixes ? prefixes.length : 0);
  for (var j = 0; j < count; j++) {
    var ly = document.createElement('div');
    ly.className = 'ch-prefix-ly p-lyric' + (j ? ' p-lyric' + (j + 1) : '') + (j >= 4 ? ' p-lyric-extra' : '') + (bold ? ' bold' : '');
    ly.textContent = (prefixes && prefixes[j]) ? prefixes[j] : NB;
    col.appendChild(ly);
  }
  return col;
}

function choralBuildLyricSuffixCol(suffixes, showChord, nLy, bold) {
  choralEnsureCss();
  var NB = String.fromCharCode(160);
  var col = document.createElement('div');
  col.className = 'ch-suffix-col';
  if (showChord) {
    var ch = document.createElement('div');
    ch.className = 'ch-prefix-chord';
    ch.textContent = NB;
    col.appendChild(ch);
  }
  var nBox = document.createElement('div');
  nBox.className = 'ch-prefix-n';
  col.appendChild(nBox);
  var count = Math.max(nLy || 0, suffixes ? suffixes.length : 0);
  for (var j = 0; j < count; j++) {
    var ly = document.createElement('div');
    ly.className = 'ch-suffix-ly p-lyric' + (j ? ' p-lyric' + (j + 1) : '') + (j >= 4 ? ' p-lyric-extra' : '') + (bold ? ' bold' : '');
    ly.textContent = (suffixes && suffixes[j]) ? suffixes[j] : NB;
    col.appendChild(ly);
  }
  return col;
}

function choralAttachBarNo(row, barNo) {
  if (!row || barNo == null || barNo === '') return;
  choralEnsureCss();
  var prevTags = row.querySelectorAll('.ch-bar-no');
  for (var i = 0; i < prevTags.length; i++) prevTags[i].remove();
  var tag = document.createElement('span');
  tag.className = 'ch-bar-no';
  tag.textContent = String(barNo);
  var prefix = row.querySelector('.ch-prefix-col .ch-prefix-n');
  if (prefix) {
    tag.style.top = '0px';
    tag.style.left = '0px';
    prefix.appendChild(tag);
  } else {
    row.style.position = 'relative';
    tag.style.top = '4px';
    tag.style.left = '-4px';
    row.appendChild(tag);
  }
}

function choralMakeSpanBar(barTok) {
  var bn = choralSplitBarNav(barTok);
  var bar = bn.bar || '|';
  var wrap = document.createElement('div');
  wrap.className = 'ch-bar-span';
  wrap.setAttribute('data-bar', bar);
  var inner = document.createElement('div');
  inner.className = 'ch-bar-inner';
  function mkLine(wPx) {
    var el = document.createElement('span');
    el.className = 'ch-bar-line';
    el.style.width = wPx + 'px';
    return el;
  }
  function mkGap(wPx) {
    var g = document.createElement('span');
    g.className = 'ch-bar-gap';
    g.style.width = wPx + 'px';
    return g;
  }
  function mkDots(side) {
    var d = document.createElement('span');
    d.className = 'ch-bar-dots-col';
    d.setAttribute('data-dot-side', side);
    return d;
  }
  if (bar === '|') { inner.appendChild(mkLine(1.3)); }
  else if (bar === '||') { inner.appendChild(mkLine(1.3)); inner.appendChild(mkGap(2)); inner.appendChild(mkLine(1.3)); }
  else if (bar === '||/' || bar === '|]') { inner.appendChild(mkLine(1.3)); inner.appendChild(mkGap(2.2)); inner.appendChild(mkLine(3.2)); }
  else if (bar === '|:') { inner.appendChild(mkLine(3.2)); inner.appendChild(mkGap(1.5)); inner.appendChild(mkLine(1.3)); inner.appendChild(mkGap(2)); inner.appendChild(mkDots('r')); }
  else if (bar === ':|') { inner.appendChild(mkDots('l')); inner.appendChild(mkGap(2)); inner.appendChild(mkLine(1.3)); inner.appendChild(mkGap(1.5)); inner.appendChild(mkLine(3.2)); }
  else if (bar === '|:|') { inner.appendChild(mkDots('l')); inner.appendChild(mkGap(2)); inner.appendChild(mkLine(1.3)); inner.appendChild(mkGap(1.5)); inner.appendChild(mkLine(3.2)); inner.appendChild(mkGap(2)); inner.appendChild(mkLine(3.2)); inner.appendChild(mkGap(1.5)); inner.appendChild(mkLine(1.3)); inner.appendChild(mkGap(2)); inner.appendChild(mkDots('r')); }
  else { inner.appendChild(mkLine(1.3)); }
  wrap.appendChild(inner);
  return wrap;
}

function choralBuildLineRow(line, ctx) {
  choralEnsureCss();
  ctx = ctx || {};
  var NB = String.fromCharCode(160);
  var show = ctx.show || { chord: true, jianpu: true, lyric: true, pinyin: false };
  var bold = (ctx.bold != null) ? !!ctx.bold : !!(line && line.b);
  var st = ctx.st || 0;
  var useFlat = !!ctx.useFlat;
  var trChordFn = ctx.trChord || function (c) { return c; };
  var setChordFn = ctx.setChordContent || function (el, tx) { el.textContent = String(tx || ''); };
  var setLyricFn = ctx.setLyricContent || function (el, tx) { el.textContent = String(tx || ''); };
  var splitChordFn = ctx.splitChordStack || (typeof CecpStrictAlign !== 'undefined' && CecpStrictAlign.splitChordStack) || function (t) { return t ? String(t).split(',') : []; };
  var splitPunctFn = ctx.splitTrailingPunct || (typeof CecpStrictAlign !== 'undefined' && CecpStrictAlign.splitTrailingPunct) || function (s) { return { base: String(s || ''), punct: '' }; };
  var normLyricFn = ctx.normLyricText || function (s) { return String(s || ''); };
  var parseTokenFn = ctx.parseJpToken || function (t) { var sp = document.createElement('span'); sp.textContent = t; return sp; };
  var mkTsFn = ctx.makeTimeSignature || function (ts) { var sp = document.createElement('span'); sp.textContent = ts; return sp; };

  var parts = choralVisibleParts(line);
  var parsedParts = [];
  var pi;
  for (pi = 0; pi < parts.length; pi++) parsedParts.push(choralParsePartMeasures(parts[pi], ctx));
  var gridSpec = choralComputeMeasureGrid(parsedParts);

  var row = document.createElement('div');
  row.className = 'sw-lrow prev-row sw-choral-row' + (bold ? ' bold' : '');
  var grid = document.createElement('div');
  grid.className = 'choral-grid';

  var naturalCols = ['auto'];
  var stretchCols = ['auto'];
  var evenCols = ['auto'];
  var colToGridCol = [];
  for (var ci = 0; ci < gridSpec.columns.length; ci++) {
    var col = gridSpec.columns[ci];
    colToGridCol.push(naturalCols.length + 1);
    if (col.kind === 'bar' || col.kind === 'ts') {
      naturalCols.push('auto');
      stretchCols.push('auto');
      evenCols.push('auto');
    } else {
      naturalCols.push('auto');
      stretchCols.push('minmax(max-content,' + col.weight + 'fr)');
      evenCols.push('minmax(max-content,1fr)');
    }
  }
  grid._choralNaturalCols = naturalCols.join(' ');
  grid._choralStretchCols = stretchCols.join(' ');
  grid._choralEvenCols = evenCols.join(' ');
  grid.style.gridTemplateColumns = grid._choralNaturalCols;

  var partMeta = [];
  var curRow = 1;
  var firstNoteRow = -1, lastNoteRow = -1;

  for (pi = 0; pi < parts.length; pi++) {
    var partObj = parts[pi];
    var parsed = parsedParts[pi];
    var hasAnyChord = false;
    if (show.chord) {
      for (var s0 = 0; s0 < parsed.slots.length; s0++) {
        if (parsed.slots[s0].chord) { hasAnyChord = true; break; }
      }
    }
    var nLy = show.lyric ? parsed.maxLyrics : 0;
    var hasAnyLyric = false;
    if (nLy > 0) {
      for (var s1 = 0; s1 < parsed.slots.length && !hasAnyLyric; s1++) {
        for (var l1 = 0; l1 < nLy; l1++) {
          if (parsed.slots[s1].lyrics[l1] != null) { hasAnyLyric = true; break; }
        }
      }
      if (!hasAnyLyric) nLy = 0;
    }

    var chordRow = hasAnyChord ? curRow++ : -1;
    var noteRow = curRow++;
    if (firstNoteRow < 0) firstNoteRow = noteRow;
    lastNoteRow = noteRow;
    var lyricRows = [];
    for (var l2 = 0; l2 < nLy; l2++) lyricRows.push(curRow++);
    var gapRow = (pi < parts.length - 1) ? curRow++ : -1;

    var slotLookup = {};
    for (var mi = 0; mi < parsed.measures.length; mi++) {
      var mItems = parsed.measures[mi].items;
      for (var ii = 0; ii < mItems.length; ii++) {
        slotLookup[mi + ':' + mItems[ii].offset] = mItems[ii];
      }
    }

    partMeta.push({
      pi: pi,
      group: (partObj && partObj.group === 'solo') ? 'solo' : 'choir',
      label: (partObj && partObj.part) || '',
      chordRow: chordRow,
      noteRow: noteRow,
      lyricRows: lyricRows,
      gapRow: gapRow,
      parsed: parsed
    });

    var gutter = document.createElement('div');
    gutter.className = 'ch-gutter-cell';
    gutter.style.gridRow = String(noteRow);
    gutter.setAttribute('data-ch-gutter-part', String(pi));
    gutter.setAttribute('data-ch-group', (partObj && partObj.group === 'solo') ? 'solo' : 'choir');
    gutter.appendChild(choralFormatPartLabel(partObj && partObj.part));
    if (pi === 0 && line && line.barNo != null && line.barNo !== '') {
      var bno = document.createElement('span');
      bno.className = 'ch-bar-no';
      bno.textContent = String(line.barNo);
      gutter.appendChild(bno);
    }
    grid.appendChild(gutter);
    if (lyricRows.length && Array.isArray(partObj && partObj.lyricPrefix) && partObj.lyricPrefix.length) {
      for (var lpi = 0; lpi < lyricRows.length; lpi++) {
        var lpTxt = partObj.lyricPrefix[lpi];
        if (lpTxt == null || lpTxt === '') continue;
        var lpEl = document.createElement('div');
        lpEl.className = 'ch-ly-prefix p-lyric' + (lpi ? ' p-lyric' + (lpi + 1) : '') + (lpi >= 4 ? ' p-lyric-extra' : '') + (bold ? ' bold' : '');
        lpEl.style.gridColumn = '1';
        lpEl.style.gridRow = String(lyricRows[lpi]);
        lpEl.textContent = String(lpTxt);
        grid.appendChild(lpEl);
      }
    }

    var partNoteCells = [];
    for (var c2 = 0; c2 < gridSpec.columns.length; c2++) {
      var gCol = gridSpec.columns[c2];
      var gColNum = colToGridCol[c2];
      if (gCol.kind === 'ts') {
        var tsCell = document.createElement('div');
        tsCell.className = 'ch-ts-cell';
        tsCell.style.gridColumn = String(gColNum);
        tsCell.style.gridRow = String(noteRow);
        tsCell.appendChild(mkTsFn(gCol.ts));
        grid.appendChild(tsCell);
        continue;
      }
      if (gCol.kind !== 'slot') continue;
      var item = slotLookup[gCol.measureIdx + ':' + gCol.offset] || null;
      if (!item) continue;

      if (chordRow > 0) {
        var chCell = document.createElement('div');
        chCell.className = 'ch-chord-cell';
        chCell.style.gridColumn = String(gColNum);
        chCell.style.gridRow = String(chordRow);
        chCell.setAttribute('data-ch-part', String(pi));
        if (item.chord) {
          var stks = splitChordFn(item.chord);
          if (stks.length <= 1) {
            setChordFn(chCell, trChordFn(item.chord, st, useFlat));
            if (ctx.chordChipDecorate) ctx.chordChipDecorate(chCell);
          } else {
            for (var sk = stks.length - 1; sk >= 0; sk--) {
              var stkEl = document.createElement('div');
              stkEl.className = 'p-chord-stk';
              setChordFn(stkEl, trChordFn(stks[sk], st, useFlat));
              if (ctx.chordChipDecorate) ctx.chordChipDecorate(stkEl);
              chCell.appendChild(stkEl);
            }
          }
        } else {
          chCell.textContent = NB;
          chCell.style.visibility = 'hidden';
        }
        grid.appendChild(chCell);
      }

      var nCell = document.createElement('div');
      nCell.className = 'ch-note-cell' + (item.tok.indexOf(String.fromCharCode(0x00B7)) >= 0 ? ' has-aug' : '');
      nCell.style.gridColumn = String(gColNum);
      nCell.style.gridRow = String(noteRow);
      nCell.style.minWidth = (gCol.ticks >= 360 ? 28 : gCol.ticks >= 240 ? 24 : gCol.ticks >= 120 ? 20 : 17) + 'px';
      nCell.setAttribute('data-ch-part', String(pi));
      if (item.noteGlobalIdx >= 0) nCell.setAttribute('data-ch-nidx', String(item.noteGlobalIdx));
      if (item.isSp) nCell.setAttribute('data-sp', '1');
      if (item.bb) nCell.setAttribute('data-bb', '1');
      if (ctx.onSlotClick) {
        var clickPartIdx = (line && Array.isArray(line.parts)) ? line.parts.indexOf(partObj) : pi;
        if (clickPartIdx < 0) clickPartIdx = pi;
        (function (pIdx, segIdx) {
          nCell.addEventListener('click', function () { ctx.onSlotClick(pIdx, segIdx); });
        })(clickPartIdx, item.segIdx);
      }
      if (show.jianpu) nCell.appendChild(parseTokenFn(item.tok));
      grid.appendChild(nCell);
      partNoteCells.push(nCell);

      for (var lr = 0; lr < lyricRows.length; lr++) {
        var lv = item.lyrics[lr];
        var lCell = document.createElement('div');
        lCell.className = 'ch-ly-cell p-lyric' + (lr ? ' p-lyric' + (lr + 1) : '') + (lr >= 4 ? ' p-lyric-extra' : '') + (show.pinyin ? ' p-lyric-py' : '') + (bold ? ' bold' : '');
        lCell.style.gridColumn = String(gColNum);
        lCell.style.gridRow = String(lyricRows[lr]);
        if (lv == null) {
          setLyricFn(lCell, NB);
        } else {
          var lsp = splitPunctFn(lv);
          if (lsp.punct) {
            lCell.className += ' has-punct';
            setLyricFn(lCell, normLyricFn(lsp.base || NB));
            var pEl = document.createElement('span');
            pEl.className = 'p-punct';
            pEl.textContent = lsp.punct;
            lCell.appendChild(pEl);
          } else {
            setLyricFn(lCell, normLyricFn(lv));
          }
        }
        grid.appendChild(lCell);
      }
    }

    if (partNoteCells.length) {
      var hasHDot = false, maxLDot = 0, hasU1 = false, hasU2 = false;
      for (var pnc0 = 0; pnc0 < partNoteCells.length; pnc0++) {
        var pncEl = partNoteCells[pnc0];
        if (!hasHDot && pncEl.querySelector('.jp-dot-top > span')) hasHDot = true;
        var ldN = pncEl.querySelectorAll('.jp-dot-bot > span').length;
        if (ldN > maxLDot) maxLDot = ldN;
        if (!hasU1 && pncEl.querySelector('.jp-u1-line')) hasU1 = true;
        if (!hasU2 && pncEl.querySelector('.jp-u2-line,.jp-u3-line')) hasU2 = true;
      }
      var pncCls = '';
      if (!hasHDot) pncCls += ' ch-no-hdot';
      if (!hasU1 && !hasU2) pncCls += ' ch-no-beam';
      else if (hasU1 && !hasU2) pncCls += ' ch-u1-only';
      if (maxLDot === 0) pncCls += ' ch-no-ldot';
      else if (maxLDot === 1) pncCls += ' ch-ldot1';
      if (pncCls) {
        for (var pnc1 = 0; pnc1 < partNoteCells.length; pnc1++) partNoteCells[pnc1].className += pncCls;
      }
    }

    if (gapRow > 0) {
      var gapEl = document.createElement('div');
      gapEl.className = (partObj && partObj.group === 'solo') ? 'ch-part-gap-solo' : 'ch-part-gap';
      gapEl.style.gridColumn = '1';
      gapEl.style.gridRow = String(gapRow);
      grid.appendChild(gapEl);
    }
  }

  for (var bIdx = 0; bIdx < gridSpec.columns.length; bIdx++) {
    var bCol = gridSpec.columns[bIdx];
    if (bCol.kind !== 'bar') continue;
    var spanBar = choralMakeSpanBar(bCol.barTok);
    spanBar.style.gridColumn = String(colToGridCol[bIdx]);
    spanBar.style.gridRow = firstNoteRow + ' / ' + (lastNoteRow + 1);
    grid.appendChild(spanBar);
  }

  row._choralMeta = partMeta;
  row.appendChild(grid);
  return row;
}

function choralComputeArcLifts(groups, tups) {
  var i, j, g, h, t, maxD = 0, minL;
  for (i = 0; i < groups.length; i++) {
    g = groups[i];
    g._d = 0;
    for (j = 0; j < groups.length; j++) {
      h = groups[j];
      if (h !== g && h.s <= g.s && g.e <= h.e && (h.e - h.s) > (g.e - g.s)) g._d++;
    }
    if (g._d > maxD) maxD = g._d;
  }
  for (i = 0; i < groups.length; i++) groups[i]._lift = maxD - groups[i]._d;
  for (i = 0; i < tups.length; i++) {
    t = tups[i];
    minL = 0;
    for (j = 0; j < groups.length; j++) {
      g = groups[j];
      if (g.tie && t.s < g.e && g.s < t.e) minL = Math.max(minL, g._lift + 1);
      else if (!g.tie && t.s <= g.s && g.e <= t.e && (t.e - t.s) > (g.e - g.s)) minL = Math.max(minL, g._lift + 1);
    }
    t._lift = minL;
  }
  return maxD;
}

function choralResetLayout(scope) {
  if (!scope || !scope.querySelectorAll) return;
  choralEnsureCss();
  var choralRows = scope.querySelectorAll('.sw-choral-row');
  for (var i = 0; i < choralRows.length; i++) {
    var grid = choralRows[i].querySelector('.choral-grid');
    if (!grid) continue;
    grid.style.width = '';
    if (grid._choralNaturalCols) grid.style.gridTemplateColumns = grid._choralNaturalCols;
    var oldBr = grid.querySelector('.ch-bracket-svg');
    if (oldBr) oldBr.remove();
    var oldArc = grid.querySelector('.ch-arc-layer');
    if (oldArc) oldArc.remove();
    var uLines = grid.querySelectorAll('.jp-u1-line,.jp-u2-line,.jp-u3-line');
    for (var u0 = 0; u0 < uLines.length; u0++) { uLines[u0].style.right = ''; uLines[u0].style.left = ''; }
    var nCells = grid.querySelectorAll('.ch-note-cell');
    for (var nc0 = 0; nc0 < nCells.length; nc0++) nCells[nc0].style.paddingTop = '';
    var cCells = grid.querySelectorAll('.ch-chord-cell');
    for (var cc0 = 0; cc0 < cCells.length; cc0++) cCells[cc0].style.marginBottom = '';
    var lyReset = grid.querySelectorAll('.ch-ly-cell');
    for (var lc0 = 0; lc0 < lyReset.length; lc0++) lyReset[lc0].style.paddingTop = '';
    var bSpans = grid.querySelectorAll('.ch-bar-span');
    for (var bs0 = 0; bs0 < bSpans.length; bs0++) { bSpans[bs0].style.paddingTop = ''; bSpans[bs0].style.paddingBottom = ''; }
    var dotCols = grid.querySelectorAll('.ch-bar-dots-col');
    for (var dc0 = 0; dc0 < dotCols.length; dc0++) dotCols[dc0].innerHTML = '';
    var bNos = grid.querySelectorAll('.ch-bar-no');
    for (var bn0 = 0; bn0 < bNos.length; bn0++) { bNos[bn0].style.top = ''; bNos[bn0].style.left = ''; }
  }
}

function choralMeasureNaturalMaxWidth(scope) {
  if (!scope || !scope.querySelectorAll) return 0;
  var choralRows = scope.querySelectorAll('.sw-choral-row');
  if (!choralRows.length) return 0;
  var maxW = 0;
  for (var i = 0; i < choralRows.length; i++) {
    var row = choralRows[i];
    var grid = row.querySelector('.choral-grid');
    var prevGridW = grid ? grid.style.width : '';
    var prevGridMinW = grid ? grid.style.minWidth : '';
    var prevGridCols = grid ? grid.style.gridTemplateColumns : '';
    if (grid) {
      grid.style.width = '';
      grid.style.minWidth = '0';
      if (grid._choralNaturalCols) grid.style.gridTemplateColumns = grid._choralNaturalCols;
    }
    var pd = row.style.display, pw = row.style.width;
    row.style.display = 'inline-flex';
    row.style.width = 'max-content';
    var w = Math.max(row.scrollWidth, row.offsetWidth);
    if (w > maxW) maxW = w;
    row.style.display = pd;
    row.style.width = pw;
    if (grid) {
      grid.style.width = prevGridW;
      grid.style.minWidth = prevGridMinW;
      grid.style.gridTemplateColumns = prevGridCols;
    }
  }
  return maxW;
}

function choralLayoutExtras(scope, opts) {
  if (!scope || !scope.querySelectorAll) return;
  opts = opts || {};
  choralEnsureCss();
  var choralRows = scope.querySelectorAll('.sw-choral-row');
  var hasPrefixOrSuffix = scope.querySelector('.ch-prefix-col,.ch-suffix-col');
  if (!choralRows.length && !hasPrefixOrSuffix) return;

  choralResetLayout(scope);

  var i, row, grid;
  var targetW = opts.targetWidth || 0;
  var allRows = scope.querySelectorAll('.sw-lrow');
  for (i = 0; i < allRows.length; i++) {
    var ar = allRows[i];
    var pd = ar.style.display, pw = ar.style.width;
    ar.style.display = 'inline-flex';
    ar.style.width = 'max-content';
    var aw = Math.max(ar.scrollWidth, ar.offsetWidth);
    if (aw > targetW) targetW = aw;
    ar.style.display = pd;
    ar.style.width = pw;
  }

  for (i = 0; i < choralRows.length; i++) {
    row = choralRows[i];
    grid = row.querySelector('.choral-grid');
    if (!grid) continue;
    var rPd = row.style.display, rPw = row.style.width;
    grid.style.minWidth = '0';
    row.style.display = 'inline-flex';
    row.style.width = 'max-content';
    var natGridW = grid.scrollWidth;
    grid.style.minWidth = '';
    row.style.display = rPd;
    row.style.width = rPw;
    if (targetW > natGridW + 2) {
      if (grid._choralStretchCols) grid.style.gridTemplateColumns = grid._choralStretchCols;
      grid.style.width = targetW + 'px';
      if (grid.scrollWidth > targetW + 4 && grid._choralEvenCols) {
        grid.style.gridTemplateColumns = grid._choralEvenCols;
        grid.style.width = targetW + 'px';
        if (grid.scrollWidth > targetW + 4 && grid._choralNaturalCols) {
          grid.style.gridTemplateColumns = grid._choralNaturalCols;
          grid.style.width = Math.max(targetW, grid.scrollWidth) + 'px';
        }
      }
    } else if (targetW > 0) {
      grid.style.width = Math.max(targetW, natGridW) + 'px';
    }
    var meta = row._choralMeta || [];
    var arcHost = document.createElement('div');
    arcHost.className = 'ch-arc-layer';
    var probe = grid.querySelector('.jp-num');
    var scale = 1;
    if (probe && probe.offsetWidth) {
      var pr = probe.getBoundingClientRect();
      if (pr.width > 0) scale = pr.width / probe.offsetWidth;
    }
    if (!scale) scale = 1;

    var ARCH = 6.5, STK = 1.4, GAP = 0.5, ASTEP = 5;
    for (var pi = 0; pi < meta.length; pi++) {
      var pm = meta[pi];
      var parsed = pm.parsed;
      var partCells = grid.querySelectorAll('.ch-note-cell[data-ch-part="' + pi + '"]');
      var cellByNidx = {};
      var cellGridCols = {};
      for (var k = 0; k < partCells.length; k++) {
        var ni = partCells[k].getAttribute('data-ch-nidx');
        if (ni != null && ni !== '') {
          cellByNidx[ni] = partCells[k];
          cellGridCols[ni] = parseInt(partCells[k].style.gridColumn, 10) || 0;
        }
      }

      var barColsSet = {};
      var barEls = grid.querySelectorAll('.ch-bar-span');
      for (var bi = 0; bi < barEls.length; bi++) {
        barColsSet[parseInt(barEls[bi].style.gridColumn, 10) || 0] = true;
      }

      var groups = (parsed.slurGroups || []).concat(parsed.tieGroups || []);
      var tups = parsed.tupletGroups || [];
      var dangles = parsed.danglingOpens || [];
      var allGroups = [];
      for (var gi = 0; gi < groups.length; gi++) allGroups.push({ s: groups[gi].s, e: groups[gi].e, tie: groups[gi].tie });
      for (var di = 0; di < dangles.length; di++) allGroups.push({ s: dangles[di].s, e: dangles[di].s, tie: dangles[di].tie, dangle: true });
      choralComputeArcLifts(allGroups, tups);

      var reserve = 0;
      var u3LowPad = 0;
      for (var np0 = 0; np0 < partCells.length; np0++) {
        if (partCells[np0].querySelector('.jp-u3-low2')) u3LowPad = Math.max(u3LowPad, 14);
        else if (partCells[np0].querySelector('.jp-u3-low1')) u3LowPad = Math.max(u3LowPad, 8);
        else if (partCells[np0].querySelector('.jp-u3-line')) u3LowPad = Math.max(u3LowPad, 4);
      }
      if (u3LowPad > 0 && pm.lyricRows && pm.lyricRows.length) {
        var firstLyRowNum = pm.lyricRows[0];
        var allLyCells = grid.querySelectorAll('.ch-ly-cell');
        for (var lpi = 0; lpi < allLyCells.length; lpi++) {
          if (parseInt(allLyCells[lpi].style.gridRow, 10) === firstLyRowNum) allLyCells[lpi].style.paddingTop = u3LowPad + 'px';
        }
      }
      for (var ai = 0; ai < allGroups.length; ai++) reserve = Math.max(reserve, 9 + (allGroups[ai]._lift || 0) * ASTEP);
      for (var ti = 0; ti < tups.length; ti++) reserve = Math.max(reserve, 14 + (tups[ti]._lift || 0) * ASTEP);
      var hasPartFermata = false;
      for (var nfi = 0; nfi < partCells.length; nfi++) {
        if (partCells[nfi].querySelector('.jp-fermata')) { hasPartFermata = true; break; }
      }
      if (hasPartFermata && pi > 0 && pm.chordRow <= 0) reserve = Math.max(reserve, 4);
      var partChords = pm.chordRow > 0 ? grid.querySelectorAll('.ch-chord-cell[data-ch-part="' + pi + '"]') : [];
      if (reserve > 0) {
        if (pm.chordRow > 0) {
          for (var ci = 0; ci < partChords.length; ci++) partChords[ci].style.marginBottom = reserve + 'px';
        } else {
          for (var nci = 0; nci < partCells.length; nci++) partCells[nci].style.paddingTop = reserve + 'px';
        }
      }

      var gridRect = grid.getBoundingClientRect();
      function measureNoteBox(col) {
        var el = col.querySelector('.jp-num') || col.querySelector('.jp-plain-sym') || col.querySelector('.jp-wrap') || col;
        var r = el.getBoundingClientRect();
        var od = col.querySelector('.jp-dot-top');
        var or = (od && od.getBoundingClientRect().height) ? od.getBoundingClientRect() : null;
        var topPx = (or && or.top < r.top) ? or.top : (r.top + Math.min(2.5, r.height * 0.12));
        return { cx: (r.left + r.width / 2 - gridRect.left) / scale, top: (topPx - gridRect.top) / scale, r: (r.right - gridRect.left) / scale };
      }

      function measurePrevLyricBot() {
        var maxB = -Infinity;
        if (pi > 0) {
          var prevPm = meta[pi - 1];
          if (prevPm && prevPm.lyricRows && prevPm.lyricRows.length) {
            var rowSet = {};
            for (var pri = 0; pri < prevPm.lyricRows.length; pri++) rowSet[String(prevPm.lyricRows[pri])] = true;
            var lyCells = grid.querySelectorAll('.ch-ly-cell');
            for (var lci = 0; lci < lyCells.length; lci++) {
              if (!rowSet[String(lyCells[lci].style.gridRow)]) continue;
              var lr = lyCells[lci].getBoundingClientRect();
              if (lr.height > 0) maxB = Math.max(maxB, (lr.bottom - gridRect.top) / scale);
            }
          } else {
            var prevNotes = grid.querySelectorAll('.ch-note-cell[data-ch-part="' + (pi - 1) + '"]');
            for (var pni = 0; pni < prevNotes.length; pni++) {
              var pnr = prevNotes[pni].getBoundingClientRect();
              if (pnr.height > 0) maxB = Math.max(maxB, (pnr.bottom - gridRect.top) / scale);
            }
          }
        } else if (row.previousElementSibling) {
          var prevEls = row.previousElementSibling.querySelectorAll('.p-lyric,.ch-ly-cell');
          for (var pei = 0; pei < prevEls.length; pei++) {
            var pr2 = prevEls[pei].getBoundingClientRect();
            if (pr2.height > 0) maxB = Math.max(maxB, (pr2.bottom - gridRect.top) / scale);
          }
        }
        return maxB;
      }

      var prevLyBot = measurePrevLyricBot();
      if (isFinite(prevLyBot) && (allGroups.length || tups.length)) {
        var minArcTop = Infinity;
        for (var ag0 = 0; ag0 < allGroups.length; ag0++) {
          var g0 = allGroups[ag0];
          var a0 = cellByNidx[g0.s], b0 = cellByNidx[g0.e];
          if (!a0 || !b0) continue;
          var nt0 = Math.min(measureNoteBox(a0).top, measureNoteBox(b0).top);
          for (var m0 = g0.s + 1; m0 < g0.e; m0++) { if (cellByNidx[m0]) nt0 = Math.min(nt0, measureNoteBox(cellByNidx[m0]).top); }
          minArcTop = Math.min(minArcTop, nt0 - GAP - ARCH - (g0._lift || 0) * ASTEP);
        }
        for (var tg0 = 0; tg0 < tups.length; tg0++) {
          var t0 = tups[tg0];
          var ta0 = cellByNidx[t0.s], tb0 = cellByNidx[t0.e];
          if (!ta0 || !tb0) continue;
          var tnt0 = Math.min(measureNoteBox(ta0).top, measureNoteBox(tb0).top);
          for (var tm0 = t0.s + 1; tm0 < t0.e; tm0++) { if (cellByNidx[tm0]) tnt0 = Math.min(tnt0, measureNoteBox(cellByNidx[tm0]).top); }
          minArcTop = Math.min(minArcTop, tnt0 - GAP - ARCH - (t0._lift || 0) * ASTEP - 5);
        }
        if (isFinite(minArcTop) && minArcTop < prevLyBot + 3) {
          var extraPad = Math.ceil((prevLyBot + 3) - minArcTop);
          if (pm.chordRow > 0) {
            for (var ci2 = 0; ci2 < partChords.length; ci2++) partChords[ci2].style.marginBottom = (reserve + extraPad) + 'px';
          } else {
            for (var nci2 = 0; nci2 < partCells.length; nci2++) partCells[nci2].style.paddingTop = (reserve + extraPad) + 'px';
          }
          gridRect = grid.getBoundingClientRect();
          prevLyBot = measurePrevLyricBot();
        }
      }

      var lineCls = ['jp-u1-line', 'jp-u2-line', 'jp-u3-line'];
      for (var uli = 0; uli < lineCls.length; uli++) {
        var cls = lineCls[uli];
        for (var si = 0; si < parsed.slots.length - 1; si++) {
          var aSlot = parsed.slots[si], bSlot = parsed.slots[si + 1];
          if (aSlot.bb) continue;
          var aCol = cellGridCols[aSlot.noteGlobalIdx], bCol = cellGridCols[bSlot.noteGlobalIdx];
          var crossedBar = false;
          for (var cChk = aCol + 1; cChk < bCol; cChk++) { if (barColsSet[cChk]) { crossedBar = true; break; } }
          if (crossedBar) continue;
          var aDom = cellByNidx[aSlot.noteGlobalIdx], bDom = cellByNidx[bSlot.noteGlobalIdx];
          if (!aDom || !bDom) continue;
          var ua = aDom.querySelector('.' + cls), ub = bDom.querySelector('.' + cls);
          if (!ua || !ub) continue;
          var ra = ua.getBoundingClientRect(), rb = ub.getBoundingClientRect();
          var uScale = ua.offsetWidth ? (ra.width / ua.offsetWidth) : scale;
          if (!uScale) uScale = scale;
          var uGap = (rb.left - ra.right) / uScale;
          if (uGap > 0.3) ua.style.right = (-(uGap + 1)) + 'px';
        }
      }

      for (var agi = 0; agi < allGroups.length; agi++) {
        var g = allGroups[agi];
        var aColDom = cellByNidx[g.s], bColDom = cellByNidx[g.e];
        if (!aColDom || !bColDom) continue;
        var ba = measureNoteBox(aColDom), bb = measureNoteBox(bColDom);
        var nt = Math.min(ba.top, bb.top);
        for (var mid = g.s + 1; mid < g.e; mid++) {
          if (cellByNidx[mid]) nt = Math.min(nt, measureNoteBox(cellByNidx[mid]).top);
        }
        var L = ba.cx;
        var W = g.dangle ? Math.max(18, (gridRect.width / scale) - L - 6) : Math.max(8, bb.cx - ba.cx);
        var topArc = nt - GAP - ARCH - (g._lift || 0) * ASTEP;
        var arcH = ARCH;
        if (isFinite(prevLyBot) && topArc < prevLyBot + 2) {
          var clampedTop = prevLyBot + 2;
          arcH = Math.max(4, (topArc + ARCH) - clampedTop);
          topArc = clampedTop;
        }
        var div = document.createElement('div');
        var css = 'position:absolute;box-sizing:border-box;pointer-events:none;left:' + L.toFixed(1) + 'px;top:' + topArc.toFixed(1) + 'px;width:' + W.toFixed(1) + 'px;height:' + arcH.toFixed(1) + 'px;border:' + STK + 'px solid currentColor;border-bottom:none;';
        css += g.dangle ? 'border-right:none;border-radius:50% 0 0 0/100% 0 0 0;' : 'border-radius:50% 50% 0 0/100% 100% 0 0;';
        div.style.cssText = css;
        arcHost.appendChild(div);
      }

      for (var tgi = 0; tgi < tups.length; tgi++) {
        var tg = tups[tgi];
        var taDom = cellByNidx[tg.s], tbDom = cellByNidx[tg.e];
        if (!taDom || !tbDom) continue;
        var tba = measureNoteBox(taDom), tbb = measureNoteBox(tbDom);
        var tnt = Math.min(tba.top, tbb.top);
        for (var tmid = tg.s + 1; tmid < tg.e; tmid++) {
          if (cellByNidx[tmid]) tnt = Math.min(tnt, measureNoteBox(cellByNidx[tmid]).top);
        }
        var tL = tba.cx, tW = Math.max(10, tbb.cx - tba.cx);
        var tTop = tnt - GAP - ARCH - (tg._lift || 0) * ASTEP;
        var tArcH = ARCH;
        if (isFinite(prevLyBot) && tTop < prevLyBot + 2) {
          var tClamped = prevLyBot + 2;
          tArcH = Math.max(4, (tTop + ARCH) - tClamped);
          tTop = tClamped;
        }
        var gapW = tW < 28 ? Math.max(8, tW * 0.35) : 12;
        var armW = Math.max(3, (tW - gapW) / 2);
        var tBase = 'position:absolute;box-sizing:border-box;pointer-events:none;top:' + tTop.toFixed(1) + 'px;height:' + tArcH.toFixed(1) + 'px;border:' + STK + 'px solid currentColor;border-bottom:none;';
        var ld = document.createElement('div');
        ld.style.cssText = tBase + 'left:' + tL.toFixed(1) + 'px;width:' + armW.toFixed(1) + 'px;border-right:none;border-radius:100% 0 0 0/100% 0 0 0;';
        var rd = document.createElement('div');
        rd.style.cssText = tBase + 'left:' + (tL + tW - armW).toFixed(1) + 'px;width:' + armW.toFixed(1) + 'px;border-left:none;border-radius:0 100% 0 0/0 100% 0 0;';
        var nm = document.createElement('div');
        nm.style.cssText = 'position:absolute;pointer-events:none;left:' + (tL + tW / 2).toFixed(1) + 'px;top:' + (tTop - 5).toFixed(1) + 'px;transform:translateX(-50%);font-size:10px;font-weight:600;line-height:1;color:currentColor;';
        nm.textContent = String(tg.n);
        arcHost.appendChild(ld); arcHost.appendChild(rd); arcHost.appendChild(nm);
      }
    }
    if (arcHost.childNodes.length) grid.appendChild(arcHost);

    var gRect = grid.getBoundingClientRect();
    function partInkRange(pIdx) {
      var cells = grid.querySelectorAll('.ch-note-cell[data-ch-part="' + pIdx + '"]');
      var minY = Infinity, maxY = -Infinity, cySum = 0, cyCnt = 0;
      for (var c = 0; c < cells.length; c++) {
        var el = cells[c].querySelector('.jp-num') || cells[c].querySelector('.jp-plain-sym') || cells[c].querySelector('.jp-wrap') || cells[c];
        var r = el.getBoundingClientRect();
        if (!r.height) continue;
        var t = (r.top - gRect.top) / scale;
        var b = (r.bottom - gRect.top) / scale;
        cySum += (t + b) / 2;
        cyCnt++;
        var dt = cells[c].querySelector('.jp-dot-top');
        if (dt && dt.getBoundingClientRect().height) t = Math.min(t, (dt.getBoundingClientRect().top - gRect.top) / scale);
        var ul = cells[c].querySelector('.jp-u3-line') || cells[c].querySelector('.jp-u2-line') || cells[c].querySelector('.jp-u1-line');
        if (ul && ul.getBoundingClientRect().height) b = Math.max(b, (ul.getBoundingClientRect().bottom - gRect.top) / scale);
        minY = Math.min(minY, t);
        maxY = Math.max(maxY, b);
      }
      return isFinite(minY) ? { top: minY, bot: maxY, cy: cyCnt ? (cySum / cyCnt) : ((minY + maxY) / 2) } : null;
    }

    var partRanges = [];
    for (var prIdx = 0; prIdx < meta.length; prIdx++) partRanges.push(partInkRange(prIdx));

    if (meta.length >= 1) {
      var topR = partRanges[0], botR = partRanges[meta.length - 1];
      if (topR && botR) {
        var barSpans = grid.querySelectorAll('.ch-bar-span');
        for (var bs = 0; bs < barSpans.length; bs++) {
          var spRect = barSpans[bs].getBoundingClientRect();
          var spTop = (spRect.top - gRect.top) / scale;
          var spBot = (spRect.bottom - gRect.top) / scale;
          var pt = Math.max(0, (topR.top - 3) - spTop);
          var pb = Math.max(0, spBot - (botR.bot + 3));
          barSpans[bs].style.paddingTop = pt.toFixed(1) + 'px';
          barSpans[bs].style.paddingBottom = pb.toFixed(1) + 'px';
          var dCols = barSpans[bs].querySelectorAll('.ch-bar-dots-col');
          if (dCols.length) {
            var innerTop = spTop + pt;
            for (var dci = 0; dci < dCols.length; dci++) {
              for (var rpi = 0; rpi < partRanges.length; rpi++) {
                if (!partRanges[rpi]) continue;
                var relY = partRanges[rpi].cy - innerTop;
                var dotUp = document.createElement('span');
                dotUp.className = 'ch-bar-dot';
                dotUp.style.top = (relY - 4).toFixed(1) + 'px';
                var dotDn = document.createElement('span');
                dotDn.className = 'ch-bar-dot';
                dotDn.style.top = (relY + 1).toFixed(1) + 'px';
                dCols[dci].appendChild(dotUp);
                dCols[dci].appendChild(dotDn);
              }
            }
          }
        }
      }
    }

    if (meta.length >= 2) {
      var soloRanges = [], choirRanges = [];
      for (var mp = 0; mp < meta.length; mp++) {
        var rg = partRanges[mp];
        if (!rg) continue;
        if (meta[mp].group === 'solo') soloRanges.push(rg);
        else choirRanges.push(rg);
      }
      if (choirRanges.length >= 1) {
        var cTop = choirRanges[0].top - 4;
        var cBot = choirRanges[choirRanges.length - 1].bot + 4;
        var svgH = Math.max(20, Math.ceil(gRect.height / scale));
        var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('class', 'ch-bracket-svg');
        svg.setAttribute('viewBox', '0 0 14 ' + svgH);
        svg.setAttribute('width', '14');
        svg.setAttribute('height', String(svgH));
        svg.style.height = svgH + 'px';
        if (soloRanges.length) {
          var sTop = soloRanges[0].top - 2;
          var soloLine = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          soloLine.setAttribute('d', 'M 2.5 ' + sTop.toFixed(1) + ' L 2.5 ' + cTop.toFixed(1));
          soloLine.setAttribute('fill', 'none');
          soloLine.setAttribute('stroke', 'currentColor');
          soloLine.setAttribute('stroke-width', '1.15');
          svg.appendChild(soloLine);
        }
        var brPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        var d = 'M 8 ' + (cTop - 4).toFixed(1) + ' Q 3.5 ' + (cTop - 1).toFixed(1) + ' 2.5 ' + cTop.toFixed(1) +
          ' L 2.5 ' + cBot.toFixed(1) +
          ' Q 3.5 ' + (cBot + 1).toFixed(1) + ' 8 ' + (cBot + 4).toFixed(1);
        brPath.setAttribute('d', d);
        brPath.setAttribute('fill', 'none');
        brPath.setAttribute('stroke', 'currentColor');
        brPath.setAttribute('stroke-width', '2.4');
        brPath.setAttribute('stroke-linecap', 'round');
        svg.appendChild(brPath);
        grid.appendChild(svg);
        var bno = grid.querySelector('.ch-bar-no');
        if (bno && bno.offsetParent) {
          var opRect = bno.offsetParent.getBoundingClientRect();
          var opTop = (opRect.top - gRect.top) / scale;
          bno.style.left = '1px';
          bno.style.top = Math.round((cTop - 4) - 14 - opTop) + 'px';
        }
      }
    }
  }

  var prefixCols = scope.querySelectorAll('.ch-prefix-col,.ch-suffix-col');
  for (var pfi = 0; pfi < prefixCols.length; pfi++) {
    var pCol = prefixCols[pfi];
    var pRow = pCol.closest('.sw-lrow');
    if (!pRow) continue;
    var firstSlot = pRow.querySelector('.prev-seg.p-slot');
    var firstChord = firstSlot && firstSlot.querySelector('.p-chord');
    var prefChord = pCol.querySelector('.ch-prefix-chord');
    if (firstChord && prefChord) {
      var fcs = getComputedStyle(firstChord);
      prefChord.style.height = firstChord.offsetHeight + 'px';
      prefChord.style.marginBottom = fcs.marginBottom;
    }
    if (firstSlot) {
      var slotLys = firstSlot.querySelectorAll('.p-lyric');
      var colLys = pCol.querySelectorAll('.p-lyric');
      for (var lsi = 0; lsi < colLys.length && lsi < slotLys.length; lsi++) {
        var sh = slotLys[lsi].offsetHeight;
        if (sh > 0) colLys[lsi].style.height = sh + 'px';
      }
    }
  }
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    CHORAL_TICK_Q: CHORAL_TICK_Q,
    choralIsMultiPartLine: choralIsMultiPartLine,
    choralVisibleParts: choralVisibleParts,
    choralPartSegs: choralPartSegs,
    choralLineLyricSegs: choralLineLyricSegs,
    choralPrimaryLyricSegs: choralPrimaryLyricSegs,
    choralSingleAtomTicks: choralSingleAtomTicks,
    choralSlotTicks: choralSlotTicks,
    choralParsePartMeasures: choralParsePartMeasures,
    choralComputeMeasureGrid: choralComputeMeasureGrid,
    choralBuildLineRow: choralBuildLineRow,
    choralBuildLyricPrefixCol: choralBuildLyricPrefixCol,
    choralBuildLyricSuffixCol: choralBuildLyricSuffixCol,
    choralAttachBarNo: choralAttachBarNo,
    choralResetLayout: choralResetLayout,
    choralMeasureNaturalMaxWidth: choralMeasureNaturalMaxWidth,
    choralLayoutExtras: choralLayoutExtras
  };
}
if (typeof window !== 'undefined') {
  window.CecpChoralLayout = {
    CHORAL_TICK_Q: CHORAL_TICK_Q,
    choralIsMultiPartLine: choralIsMultiPartLine,
    choralVisibleParts: choralVisibleParts,
    choralPartSegs: choralPartSegs,
    choralLineLyricSegs: choralLineLyricSegs,
    choralPrimaryLyricSegs: choralPrimaryLyricSegs,
    choralParsePartMeasures: choralParsePartMeasures,
    choralComputeMeasureGrid: choralComputeMeasureGrid,
    choralBuildLineRow: choralBuildLineRow,
    choralBuildLyricPrefixCol: choralBuildLyricPrefixCol,
    choralBuildLyricSuffixCol: choralBuildLyricSuffixCol,
    choralAttachBarNo: choralAttachBarNo,
    choralResetLayout: choralResetLayout,
    choralMeasureNaturalMaxWidth: choralMeasureNaturalMaxWidth,
    choralLayoutExtras: choralLayoutExtras
  };
}
/* ═══════════ CECP-CHORAL-LAYOUT v1 END ═══════════ */
