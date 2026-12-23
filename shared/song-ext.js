/* ═══════════ CECP-SONG-EXT v1 BEGIN ═══════════
   共享模块：{sp} 专属空格渲染 + 移调占位补偿。
   本块在以下三个文件中逐字节相同（权威版本 = shared/song-ext.js）：
     musiclib/musiclib.js / youth-engine.js / musictool/musictool.js
   修改流程：先改 shared/song-ext.js，再同步三处，diff 校验一致。
   注意：本块内禁止出现反斜杠字符
   （musictool.js 经 CMS 部署会丢失一层反斜杠），
   转义字符一律用 String.fromCharCode 构造。 */
var SP_TOKEN='{sp}';
var SP_TAB=String.fromCharCode(9);
var SP_HANGUL_FILLER=String.fromCharCode(0x3164);
var SP_IDEO_SPACE=String.fromCharCode(0x3000);
var SP_WIDTH_CACHE={};
function spHasToken(text){
  return String(text||'').indexOf(SP_TOKEN)>=0;
}
function spStripTokens(text){
  return String(text||'').split(SP_TOKEN).join('');
}
function spMeasureWidth(el,sample){
  if(!el||!document.body)return 0;
  var cs=getComputedStyle(el);
  var key=sample+'|'+cs.font+'|'+cs.letterSpacing+'|'+cs.wordSpacing+'|'+cs.lineHeight;
  if(Object.prototype.hasOwnProperty.call(SP_WIDTH_CACHE,key))return SP_WIDTH_CACHE[key];
  var probe=document.createElement('span');
  probe.style.cssText='position:absolute;left:-9999px;top:-9999px;visibility:hidden;white-space:pre;pointer-events:none;';
  probe.style.font=cs.font;
  probe.style.letterSpacing=cs.letterSpacing;
  probe.style.wordSpacing=cs.wordSpacing;
  probe.style.lineHeight=cs.lineHeight;
  probe.textContent=sample;
  document.body.appendChild(probe);
  var w=probe.getBoundingClientRect().width;
  probe.remove();
  SP_WIDTH_CACHE[key]=w;
  return w;
}
function spAppendGap(el,cls,width){
  var gap=document.createElement('span');
  gap.className=cls;
  gap.setAttribute('aria-hidden','true');
  gap.style.display='inline-block';
  gap.style.width=width+'px';
  gap.textContent=' ';
  el.appendChild(gap);
}
function spSetContent(el,text,kind,fallback){
  var raw=String(text||'');
  if(raw.indexOf(SP_TOKEN)<0){fallback(el,raw);return;}
  var sample=kind==='chord'?'0':'我';
  var cls=kind==='chord'?'chord-gap sp-gap':'lyric-gap sp-gap';
  var width=spMeasureWidth(el,sample);
  el.textContent='';
  var parts=raw.split(SP_TOKEN);
  for(var i=0;i<parts.length;i++){
    if(i>0)spAppendGap(el,cls,width);
    if(parts[i]){
      var sub=document.createElement('span');
      el.appendChild(sub);
      fallback(sub,parts[i]);
    }
  }
}
function setChordContentEx(el,text,fallback){
  spSetContent(el,text,'chord',fallback);
}
function setLyricContentEx(el,text,fallback){
  spSetContent(el,text,'lyric',fallback);
}
function spIsGapChar(ch){
  return ch===' '||ch===SP_TAB||ch===SP_HANGUL_FILLER;
}
function spTokenizeChord(text){
  var raw=String(text||''),out=[],i=0,cur='';
  function flushText(){
    if(cur){out.push({gap:false,text:cur});cur='';}
  }
  while(i<raw.length){
    var isSp=raw.substr(i,SP_TOKEN.length)===SP_TOKEN;
    var ch=raw.charAt(i);
    if(isSp||spIsGapChar(ch)){
      flushText();
      var units=[];
      while(i<raw.length){
        if(raw.substr(i,SP_TOKEN.length)===SP_TOKEN){
          units.push(SP_TOKEN);i+=SP_TOKEN.length;continue;
        }
        var gc=raw.charAt(i);
        if(spIsGapChar(gc)){units.push(gc);i++;continue;}
        break;
      }
      out.push({gap:true,units:units});
      continue;
    }
    cur+=ch;i++;
  }
  flushText();
  return out;
}
function spResizeGapRun(units,len){
  var mapped=[];
  for(var i=0;i<units.length;i++){
    var u=units[i];
    mapped.push(u===SP_HANGUL_FILLER?SP_IDEO_SPACE:u);
  }
  if(!mapped.length||len<=0)return '';
  var out='';
  for(var j=0;j<len;j++)out+=mapped[j%mapped.length];
  return out;
}
function trChordEx(text,st,useFlat,trChordFn){
  var raw=String(text||'');
  if(raw.indexOf(SP_TOKEN)<0)return trChordFn(raw,st,useFlat);
  var parts=spTokenizeChord(raw),out='',i=0;
  while(i<parts.length){
    var part=parts[i];
    if(part.gap){out+=part.units.join('');i++;continue;}
    var tr=trChordFn(part.text,st,useFlat);
    out+=tr;
    if(i+1<parts.length&&parts[i+1].gap){
      var units=parts[i+1].units;
      var nextLen=units.length+(Array.from(part.text).length-Array.from(tr).length);
      if(nextLen<0)nextLen=0;
      if(nextLen===0&&i+2<parts.length&&!parts[i+2].gap)nextLen=1;
      out+=spResizeGapRun(units,nextLen);
      i+=2;continue;
    }
    i++;
  }
  return out;
}
/* Keep lyric / lyric2 / lyricN compatible, including empty intermediate lanes. */
function songLyricKeys(seg){
  var last=1;
  Object.keys(seg||{}).forEach(function(key){
    if(/^lyric([2-9]|[1-9][0-9]+)$/.test(key))last=Math.max(last,Number(key.slice(5)));
  });
  var keys=['lyric'];
  for(var i=2;i<=last;i++)keys.push('lyric'+i);
  return keys;
}
function songLyricRows(seg){
  return songLyricKeys(seg).map(function(key){return seg[key]==null?'':String(seg[key]);});
}
/* Equal lane counts keep notes and each stanza level across adjacent cells. */
function normalizeLyricLanes(row){
  row.querySelectorAll('[data-lyric-pad]').forEach(function(el){el.remove();});
  var cells=[],count=0;
  row.querySelectorAll('.prev-seg').forEach(function(cell){
    var lyrics=Array.prototype.filter.call(cell.children,function(el){return el.classList.contains('p-lyric');});
    if(!lyrics.length)return;
    lyrics.forEach(function(el,index){
      if(index<4)return;
      var hues=[25,185,345,75,255,200];
      var hue=index<10?hues[index-4]:(25+(index-4)*137.508)%360;
      el.style.setProperty('--lyric-hue',String(hue));
    });
    cells.push({cell:cell,lyrics:lyrics});count=Math.max(count,lyrics.length);
  });
  cells.forEach(function(item){
    for(var i=item.lyrics.length;i<count;i++){
      var el=document.createElement('div');
      el.className='p-lyric p-lyric'+(i+1)+(i>=4?' p-lyric-extra':'')+(item.lyrics[0].classList.contains('bold')?' bold':'')+(item.lyrics[0].classList.contains('p-lyric-py')?' p-lyric-py':'');
      el.textContent=String.fromCharCode(160);el.setAttribute('data-lyric-pad','');el.setAttribute('aria-hidden','true');item.cell.appendChild(el);
    }
  });
}
function segIsLabelBlock(seg){
  return !!seg&&typeof seg==='object'&&typeof seg.label==='string';
}
function segIsRenderableBlock(seg){
  if(!seg||typeof seg!=='object')return false;
  if(segIsLabelBlock(seg))return true;
  return typeof seg.chord!=='undefined'||typeof seg.n!=='undefined'||songLyricKeys(seg).some(function(key){return typeof seg[key]!=='undefined';});
}
var SEC_LABEL_COLORS=[
  ['pre-chorus','prechorus','pre chorus','前副歌','导歌','#0d9488'],
  ['chorus','副歌','#e8590c'],
  ['verse','主歌','#2f6fdb'],
  ['bridge','桥段','桥','#7c3aed'],
  ['intro','前奏','#6b7280'],
  ['outro','ending','尾奏','尾声','#b45309']
];
var SEC_LABEL_FALLBACK=['#db2777','#0891b2','#4f46e5','#65a30d','#9333ea','#0284c7'];
function secLabelColor(text){
  var t=String(text||'').toLowerCase();
  for(var i=0;i<SEC_LABEL_COLORS.length;i++){
    var grp=SEC_LABEL_COLORS[i];
    for(var j=0;j<grp.length-1;j++){
      if(grp[j]&&t.indexOf(grp[j])>=0)return grp[grp.length-1];
    }
  }
  var h=0;
  for(var k=0;k<t.length;k++)h=(h*31+t.charCodeAt(k))%997;
  return SEC_LABEL_FALLBACK[h%SEC_LABEL_FALLBACK.length];
}
var SEC_LABEL_TOP_GAP_PX=3;
/* ── 段落标记(严格模式)的锚点 ──
   严格模式的段落标记单独占一行 .strict-label-row，徽章用的是 left:dx / top:dy 的
   **绝对像素** —— 作者在自然排版下一格一格拖出来的(song JSON 的 dx/dy)。
   v2 一压紧行高、一拉宽行，音符就走了、行高也变了，徽章会指错拍子、掉到音符上。
   所以每次重排前先记下「它指着哪一列、列内哪个位置、离这行音符行多高」，
   重排完按新坐标放回去：徽章还是压在原来那一拍、离音符一样高。
   left/top 都是 relative 定位，改了不影响任何布局，放回去之后不必重新测量。
   老格式的标记是 inline 挂在行里跟着音符走的(placeSecLabel 每次重排都会重新定位)，不用管。
   data-a4-l0/t0 = 第一次见到时的原始 dx/dy，resetScoreFit 每次先归位 —— 否则反复 fit 会把
   补偿量一次次叠上去(跟 justify 的 data-ml-just 幂等是同一个道理)。 */
function secLabelTags(scope){
  return (scope&&scope.querySelectorAll)?scope.querySelectorAll('.strict-label-row .sec-label'):[];
}
function secLabelsReset(scope){
  Array.prototype.forEach.call(secLabelTags(scope),function(tag){
    if(tag.parentElement&&tag.parentElement.classList.contains('strict-label-row'))tag.parentElement.style.height='';
    if(!tag.hasAttribute('data-a4-l0'))return;
    tag.style.left=tag.getAttribute('data-a4-l0')+'px';
    tag.style.top=tag.getAttribute('data-a4-t0')+'px';
  });
  if(scope&&scope.querySelectorAll){
    scope.querySelectorAll('[data-sl-pad]').forEach(function(el){
      el.style.paddingTop='';
      el.style.paddingBottom='';
      el.removeAttribute('data-sl-pad');
    });
  }
}
function secLabelInitMeta(tag,row){
  if(!tag.hasAttribute('data-a4-l0')){
    tag.setAttribute('data-a4-l0',(parseFloat(tag.style.left)||0));
    tag.setAttribute('data-a4-t0',(parseFloat(tag.style.top)||0));
  }
  if(!tag.hasAttribute('data-sl-pos')){
    var tr=tag.getBoundingClientRect(),rr=row.getBoundingClientRect();
    var firstNote=row.querySelector('.jp-num,.jp-plain-sym')||row.querySelector('.p-n');
    var nr=firstNote?firstNote.getBoundingClientRect():null;
    var noteMid=nr?(nr.top+nr.bottom)/2:(rr.top+rr.height*0.45);
    tag.setAttribute('data-sl-pos',((tr.top+tr.bottom)/2>noteMid)?'below':'above');
  }
}
function secLabelsSnapshot(scope){
  var marks=[];
  Array.prototype.forEach.call(secLabelTags(scope),function(tag){
    var line=tag.closest?tag.closest('.sw-lline'):null;
    var row=line?line.querySelector('.sw-lrow'):null;
    if(!row)return;
    secLabelInitMeta(tag,row);
    var rr=row.getBoundingClientRect(),tr=tag.getBoundingClientRect();
    var x=tr.left-rr.left,w=tr.width;
    var cols=row.querySelectorAll('.prev-seg'),col=null,frac=0,i,cr;
    for(i=0;i<cols.length;i++){
      cr=cols[i].getBoundingClientRect();
      if(cr.left-rr.left<=x||i===0)col=cols[i];else break;
    }
    if(col){cr=col.getBoundingClientRect();frac=cr.width?((x-(cr.left-rr.left))/cr.width):0;}
    var isJump=tag.classList.contains('sec-label-jump');
    var note=isJump?null:(row.querySelector('.jp-num,.jp-plain-sym')||row.querySelector('.p-n'));
    var chordFloor=Infinity;
    row.querySelectorAll('.p-chord:not(.empty)').forEach(function(ch){
      var rg=document.createRange();rg.selectNodeContents(ch);var r=rg.getBoundingClientRect();
      if(r.height>0)chordFloor=Math.min(chordFloor,r.top);
    });
    var refTop=isJump?(isFinite(chordFloor)?chordFloor:rr.top):(note?note.getBoundingClientRect().top:rr.top);
    var prevLine=line.previousElementSibling;
    marks.push({tag:tag,line:line,prevLine:prevLine,row:row,col:col,frac:frac,x:x,w:w,rowW:row.offsetWidth||1,nearEnd:(x+w>=rr.width-24),
                isJump:isJump,note:note,gap:tr.top-refTop});
  });
  return marks;
}
function secLabelHorizOverlap(a,b,pad){
  return a.left<b.right+pad&&a.right>b.left-pad;
}
function secLabelHasVisibleText(s){
  var str=String(s||'');
  for(var i=0;i<str.length;i++){
    var c=str.charCodeAt(i);
    if(c>32&&c!==160&&c!==0x3164&&c!==0x3000)return true;
  }
  return false;
}
function secLabelCollectTextRects(container,sel){
  if(!container)return [];
  var out=[];
  container.querySelectorAll(sel).forEach(function(el){
    if(!secLabelHasVisibleText(el.textContent))return;
    var rg=document.createRange();rg.selectNodeContents(el);
    var r=rg.getBoundingClientRect();
    if(r.width>0.5&&r.height>0.5)out.push(r);
  });
  return out;
}
function secLabelCollectBoxRects(container,sel){
  if(!container)return [];
  var out=[];
  container.querySelectorAll(sel).forEach(function(el){
    var r=el.getBoundingClientRect();
    if(r.width>0.5&&r.height>0.5)out.push(r);
  });
  return out;
}
function secLabelCollectVoltaRects(row,sc){
  if(!row)return [];
  var out=[];
  row.querySelectorAll('.prev-volta,.jp-volta').forEach(function(house){
    var r=house.getBoundingClientRect();
    var rail=getComputedStyle(house,'::before');
    if(rail.content!=='none'&&r.width>0){
      var top=r.top+(parseFloat(rail.top)||0)*sc;
      var left=r.left+(parseFloat(rail.left)||0)*sc;
      var right=r.right-(parseFloat(rail.right)||0)*sc;
      var height=(parseFloat(rail.height)||10)*sc;
      if(right>left)out.push({left:left,right:right,top:top,bottom:top+Math.max(height,12*sc)});
    }
  });
  return out;
}
function secLabelRowAboveObstacles(row,sc){
  if(!row)return [];
  return secLabelCollectBoxRects(row,'.jp-num,.jp-plain-sym,.jp-dot-top > span,.jp-grace-num,.jp-grace-dot-top > span,.jp-barline,.jp-navmark svg,[data-jp-nav-above="1"] .jp-bar-top svg,.strict-arc-svg > div,.strict-arc-svg path,.strict-arc-svg text,.strict-arc-tup text')
    .concat(secLabelCollectVoltaRects(row,sc))
    .concat(secLabelCollectTextRects(row,'.p-chord:not(.empty)'));
}
function secLabelRowBottomObstacles(row){
  if(!row)return [];
  return secLabelCollectTextRects(row,'.p-lyric:not([data-lyric-pad])')
    .concat(secLabelCollectBoxRects(row,'.jp-num,.jp-plain-sym,.jp-dot-bot > span,.jp-u1-line,.jp-u2-line,.jp-u3-line,.jp-under,.jp-bar-bot,.jp-barline'));
}
function secLabelAddPadTop(el,px){
  if(!el||!(px>0.2))return;
  var cur=parseFloat(getComputedStyle(el).paddingTop)||0;
  el.style.paddingTop=(cur+px).toFixed(1)+'px';
  el.setAttribute('data-sl-pad','1');
}
/* 严格模式段落/跳转标记避让：保证标记永不压到本行音符/弧/房子/和弦/歌词或相邻行元素。
   在 fitRows 最终测量之前调用，添加在行上的 paddingTop/Bottom 会计入 natural.height 并受 A4 缩放保护。 */
function resolveStrictLabelCollisions(scope){
  if(!scope||!scope.querySelectorAll)return;
  var allLines=Array.prototype.slice.call(scope.querySelectorAll('.sw-lline'));
  if(!allLines.length)return;
  var sc=scoreHeightScale(scope)||1;
  var GAP=3,X_PAD=3;
  allLines.forEach(function(line,lineIdx){
    var row=line.querySelector('.sw-lrow');
    var tags=Array.prototype.slice.call(line.querySelectorAll('.strict-label-row .sec-label'));
    if(!row||!tags.length)return;
    tags.forEach(function(tag){secLabelInitMeta(tag,row);});
    var aboveTags=tags.filter(function(t){return t.getAttribute('data-sl-pos')!=='below';});
    var belowTags=tags.filter(function(t){return t.getAttribute('data-sl-pos')==='below';});
    if(aboveTags.length){
      aboveTags.sort(function(a,b){return b.getBoundingClientRect().top-a.getBoundingClientRect().top;});
      var aboveObs=secLabelRowAboveObstacles(row,sc);
      var placedAbove=[];
      aboveTags.forEach(function(tag){
        var tr=tag.getBoundingClientRect();
        var floorY=Infinity;
        aboveObs.concat(placedAbove).forEach(function(ob){
          if(secLabelHorizOverlap(tr,ob,X_PAD*sc))floorY=Math.min(floorY,ob.top);
        });
        if(isFinite(floorY)&&tr.bottom>floorY-GAP*sc){
          var shift=(tr.bottom-(floorY-GAP*sc))/sc;
          tag.style.top=((parseFloat(tag.style.top)||0)-shift).toFixed(1)+'px';
          tr=tag.getBoundingClientRect();
        }
        placedAbove.push(tr);
      });
      var upperObs=[];
      var prevEl=line.previousElementSibling;
      if(prevEl&&prevEl.classList.contains('sw-lsec-name')&&prevEl.offsetHeight>0){
        upperObs.push(prevEl.getBoundingClientRect());
      }
      if(lineIdx>0){
        var prevLine=allLines[lineIdx-1];
        var prevRow=prevLine.querySelector('.sw-lrow');
        if(prevRow)upperObs=upperObs.concat(secLabelRowBottomObstacles(prevRow));
        prevLine.querySelectorAll('.strict-label-row .sec-label[data-sl-pos="below"]').forEach(function(bt){
          var r=bt.getBoundingClientRect();
          if(r.width>0.5&&r.height>0.5)upperObs.push(r);
        });
      }
      var scopeTop=scope.getBoundingClientRect().top+2*sc;
      var needPadTop=0;
      aboveTags.forEach(function(tag){
        var tr=tag.getBoundingClientRect();
        var ceilY=scopeTop;
        upperObs.forEach(function(ob){
          if(secLabelHorizOverlap(tr,ob,X_PAD*sc))ceilY=Math.max(ceilY,ob.bottom+GAP*sc);
        });
        if(tr.top<ceilY)needPadTop=Math.max(needPadTop,(ceilY-tr.top)/sc);
      });
      secLabelAddPadTop(line,needPadTop);
    }
    if(belowTags.length){
      belowTags.sort(function(a,b){return a.getBoundingClientRect().top-b.getBoundingClientRect().top;});
      var botObs=secLabelRowBottomObstacles(row);
      var placedBelow=[];
      belowTags.forEach(function(tag){
        var tr=tag.getBoundingClientRect();
        var ceilY=-Infinity;
        botObs.concat(placedBelow).forEach(function(ob){
          if(secLabelHorizOverlap(tr,ob,X_PAD*sc))ceilY=Math.max(ceilY,ob.bottom);
        });
        if(isFinite(ceilY)&&tr.top<ceilY+GAP*sc){
          var shift=(ceilY+GAP*sc-tr.top)/sc;
          tag.style.top=((parseFloat(tag.style.top)||0)+shift).toFixed(1)+'px';
          tr=tag.getBoundingClientRect();
        }
        placedBelow.push(tr);
      });
      if(lineIdx+1<allLines.length){
        var nextLine=allLines[lineIdx+1];
        var nextRow=nextLine.querySelector('.sw-lrow');
        var nextObs=nextRow?secLabelRowAboveObstacles(nextRow,sc):[];
        var nextPrevEl=nextLine.previousElementSibling;
        var hasSecName=nextPrevEl&&nextPrevEl.classList.contains('sw-lsec-name')&&nextPrevEl.offsetHeight>0;
        if(hasSecName)nextObs.push(nextPrevEl.getBoundingClientRect());
        var needNextPT=0;
        belowTags.forEach(function(tag){
          var tr=tag.getBoundingClientRect();
          var nextFloorY=Infinity;
          nextObs.forEach(function(ob){
            if(secLabelHorizOverlap(tr,ob,X_PAD*sc))nextFloorY=Math.min(nextFloorY,ob.top);
          });
          if(isFinite(nextFloorY)&&tr.bottom>nextFloorY-GAP*sc){
            needNextPT=Math.max(needNextPT,(tr.bottom-(nextFloorY-GAP*sc))/sc);
          }
        });
        secLabelAddPadTop(hasSecName?nextLine.parentElement:nextLine,needNextPT);
      }else{
        var needBot=0;
        var lr=line.getBoundingClientRect();
        belowTags.forEach(function(tag){
          var tr=tag.getBoundingClientRect();
          if(tr.bottom>lr.bottom-2*sc)needBot=Math.max(needBot,(tr.bottom-lr.bottom)/sc+2);
        });
        if(needBot>0.2){
          var curPB=parseFloat(getComputedStyle(row).paddingBottom)||0;
          row.style.paddingBottom=(curPB+needBot).toFixed(1)+'px';
          row.setAttribute('data-sl-pad','1');
        }
      }
    }
  });
}
function secLabelsRestore(marks){
  if(!marks||!marks.length)return;
  marks.forEach(function(m){
    var rr=m.row.getBoundingClientRect(),x=m.x;
    if(m.col){var cr=m.col.getBoundingClientRect();x=(cr.left-rr.left)+m.frac*cr.width;}
    else x=m.x*(m.row.offsetWidth||1)/m.rowW;      // 没有音位列可锚(纯记号行)：按行宽等比挪
    if(m.nearEnd && x+(m.w||0)>rr.width) x=Math.max(0,rr.width-(m.w||0));
    m.tag.style.left=x.toFixed(1)+'px';
    if(m.gap!=null){
      var refTop=rr.top;
      if(m.isJump){
        var chordFloor=Infinity;
        m.row.querySelectorAll('.p-chord:not(.empty)').forEach(function(ch){
          var rg=document.createRange();rg.selectNodeContents(ch);var r=rg.getBoundingClientRect();
          if(r.height>0)chordFloor=Math.min(chordFloor,r.top);
        });
        refTop=isFinite(chordFloor)?chordFloor:rr.top;
      }else if(m.note){
        refTop=m.note.getBoundingClientRect().top;
      }
      var now=m.tag.getBoundingClientRect().top-refTop;
      var newTop=(parseFloat(m.tag.style.top)||0)+(m.gap-now);
      m.tag.style.top=newTop.toFixed(1)+'px';
    }
  });
  var scope=marks[0].line&&(marks[0].line.closest('.sw-lb')||marks[0].line.parentElement);
  if(scope)resolveStrictLabelCollisions(scope);
}
function segRenderLabelBlock(seg,row){
  var holder=document.createElement('span');
  holder.className='sec-label-holder';
  holder.style.cssText='display:inline-block;width:0;overflow:visible;vertical-align:top;position:relative;align-self:stretch;';
  holder.setAttribute('aria-hidden','true');
  var tag=document.createElement('span');
  var jump=seg.style==='jump';
  tag.className='sec-label'+(jump?' sec-label-jump':'');
  var color=secLabelColor(seg.label);
  var dx=Number(seg.dx)||0;
  var dy=Number(seg.dy)||0;   // 上下偏移(可拖)：正=往下,可把标记拖到谱下方当 Fine 用
  var base='display:inline-block;position:absolute;left:'+dx+'px;top:'+(16+dy)+'px;white-space:nowrap;line-height:1.4;font-size:0.58em;padding:0 7px;border-radius:999px;box-sizing:border-box;letter-spacing:0.4px;z-index:2;';
  if(jump){
    tag.style.cssText=base+'font-style:italic;font-weight:600;color:'+color+';border:1px solid '+color+';background:transparent;opacity:0.92;';
  }else{
    tag.style.cssText=base+'font-weight:700;color:#ffffff;border:1px solid '+color+';background:'+color+';';
  }
  tag.textContent=String(seg.label||'');
  holder.appendChild(tag);
  /* 给段落标记让出一条带(把和弦顶上去)并把徽章定位到和弦下方。
     ⚠️ 这里必须能重试：makeSecLabel 是在内存里拼行时调用的，
     youth 这类「先拼好整首再交给宿主 append」的路径，首帧 holder.isConnected 还是 false。
     老代码是一次性 rAF + 直接 return，于是回调永远没跑成 —— 徽章停在初始 top:16px、
     和弦也没让位，两者就撞在一起（严格模式因为 layoutStrictArcsAll 每次都会重设
     .p-chord 的 marginBottom，所以看不出问题）。 */
  function placeSecLabel(keepChordHeight){
    if(!holder.isConnected)return false;
    var scope=holder.closest?holder.closest('.prev-row'):null;
    if(!scope)return false;
    var pillH=tag.offsetHeight||13;
    var band=pillH+SEC_LABEL_TOP_GAP_PX*2;
    var chords=scope.querySelectorAll('.p-chord');
    for(var i=0;!keepChordHeight&&i<chords.length;i++){
      chords[i].style.marginBottom=(2+band)+'px';
    }
    var ref=holder.nextElementSibling;
    while(ref&&!(ref.querySelector&&ref.querySelector('.p-chord')))ref=ref.nextElementSibling;
    if(!ref){
      ref=holder.previousElementSibling;
      while(ref&&!(ref.querySelector&&ref.querySelector('.p-chord')))ref=ref.previousElementSibling;
    }
    var ch=ref?ref.querySelector('.p-chord'):scope.querySelector('.p-chord');
    if(ch){
      var hr=holder.getBoundingClientRect();
      var cr=ch.getBoundingClientRect();
      var scale=(holder.offsetHeight&&hr.height)?(hr.height/holder.offsetHeight):1;
      if(!scale)scale=1;
      tag.style.top=((cr.bottom-hr.top)/scale+SEC_LABEL_TOP_GAP_PX+dy)+'px';
    }
    return true;
  }
  holder.cecpPlaceSecLabel=placeSecLabel;   // 宿主布局settle后可再调一次
  if(typeof requestAnimationFrame==='function'){
    var tries=0;
    (function retry(){
      if(placeSecLabel())return;
      if(++tries>40)return;                 // 约 40 帧兜底，避免节点永远不入档时空转
      requestAnimationFrame(retry);
    })();
  }
  return holder;
}
function normalizeSectionLabelItem(item){
  if(!item||typeof item!=='object')return null;
  var text=typeof item.label==='string'?item.label.trim():'';
  if(!text)return null;
  var sec=Math.max(0,parseInt(item.sec,10)||0);
  var line=Math.max(0,parseInt(item.line,10)||0);
  var x=Number(item.x);if(!isFinite(x))x=0;
  x=Math.round(x*10000)/10000;
  var dy=Number(item.dy);if(!isFinite(dy))dy=0;
  dy=Math.round(dy);
  var out={label:text,sec:sec,line:line,x:x,dy:dy};
  if(item.style==='jump')out.style='jump';
  return out;
}
function normalizeSectionLabels(list){
  if(!Array.isArray(list))return [];
  var out=[],i,n;
  for(i=0;i<list.length;i++){
    n=normalizeSectionLabelItem(list[i]);
    if(n)out.push(n);
  }
  return out;
}
function createFreeSectionLabelEl(item){
  var norm=normalizeSectionLabelItem(item);
  if(!norm)return null;
  var tag=document.createElement('span');
  var jump=norm.style==='jump';
  tag.className='sec-label sec-label-free'+(jump?' sec-label-jump':'');
  var color=secLabelColor(norm.label);
  var base='display:inline-block;position:absolute;left:0px;top:0px;white-space:nowrap;line-height:1.4;font-size:13px;padding:0 7px;border-radius:999px;box-sizing:border-box;letter-spacing:0.4px;z-index:6;';
  if(jump){
    tag.style.cssText=base+'font-style:italic;font-weight:600;color:'+color+';border:1px solid '+color+';background:transparent;opacity:0.92;';
  }else{
    tag.style.cssText=base+'font-weight:700;color:#ffffff;border:1px solid '+color+';background:'+color+';';
  }
  tag.textContent=norm.label;
  tag.setAttribute('data-fl-sec',String(norm.sec));
  tag.setAttribute('data-fl-line',String(norm.line));
  tag.setAttribute('data-fl-x',String(norm.x));
  tag.setAttribute('data-fl-dy',String(norm.dy));
  return tag;
}
function measureRowContentSpan(row){
  if(!row)return {originX:0,spanW:1,rect:null,scale:1};
  var rr=row.getBoundingClientRect();
  var scale=(row.offsetWidth&&rr.width)?(rr.width/row.offsetWidth):1;
  if(!scale||!isFinite(scale))scale=1;
  var segs=row.querySelectorAll('.prev-seg');
  if(segs&&segs.length){
    var firstR=segs[0].getBoundingClientRect();
    var lastR=segs[segs.length-1].getBoundingClientRect();
    return {
      originX:(firstR.left-rr.left)/scale,
      spanW:Math.max(1,(lastR.right-firstR.left)/scale),
      rect:rr,
      scale:scale
    };
  }
  return {
    originX:0,
    spanW:Math.max(1,row.offsetWidth||(rr.width/scale)||1),
    rect:rr,
    scale:scale
  };
}
function attachFreeSectionLabels(scope,list){
  if(!scope||!scope.querySelectorAll)return;
  var items=normalizeSectionLabels(list);
  if(!items.length)return;
  var lines=scope.querySelectorAll('.sw-lline');
  if(!lines.length)return;
  var byKey={},bySec={},i,lineEl,si,li,secList;
  for(i=0;i<lines.length;i++){
    lineEl=lines[i];
    si=parseInt(lineEl.getAttribute('data-sec-idx'),10);
    li=parseInt(lineEl.getAttribute('data-line-idx'),10);
    if(!isNaN(si)&&!isNaN(li)){
      byKey[si+'-'+li]=lineEl;
      if(!bySec[si])bySec[si]=[];
      bySec[si].push({li:li,el:lineEl});
    }
  }
  for(i=0;i<items.length;i++){
    var item=items[i];
    var target=byKey[item.sec+'-'+item.line];
    if(!target){
      secList=bySec[item.sec];
      if(secList&&secList.length){
        var best=secList[0],bestD=Math.abs(secList[0].li-item.line),k,d;
        for(k=1;k<secList.length;k++){
          d=Math.abs(secList[k].li-item.line);
          if(d<bestD){best=secList[k];bestD=d;}
        }
        target=best.el;
      }else{
        target=lines[Math.min(lines.length-1,Math.max(0,item.line))];
      }
    }
    if(!target)continue;
    target.style.position='relative';
    var host=target.querySelector('.sec-free-host');
    if(!host){
      host=document.createElement('div');
      host.className='sec-free-host';
      host.setAttribute('aria-hidden','true');
      host.style.cssText='position:absolute;left:0;top:0;width:0;height:0;overflow:visible;pointer-events:none;z-index:6;';
      target.appendChild(host);
    }
    var tag=createFreeSectionLabelEl(item);
    if(tag)host.appendChild(tag);
  }
}
function layoutFreeSectionLabels(scope){
  if(!scope||!scope.querySelectorAll)return;
  var tags=scope.querySelectorAll('.sec-free-host .sec-label-free');
  if(!tags.length)return;
  var i,tag,lineEl,row,lr,span,rowOffL,rowOffT,x,dy;
  for(i=0;i<tags.length;i++){
    tag=tags[i];
    lineEl=tag.closest?tag.closest('.sw-lline'):null;
    row=lineEl?lineEl.querySelector('.sw-lrow'):null;
    if(!lineEl||!row)continue;
    lr=lineEl.getBoundingClientRect();
    span=measureRowContentSpan(row);
    if(!span.rect)continue;
    rowOffL=(span.rect.left-lr.left)/span.scale;
    rowOffT=(span.rect.top-lr.top)/span.scale;
    x=Number(tag.getAttribute('data-fl-x'));if(!isFinite(x))x=0;
    dy=Number(tag.getAttribute('data-fl-dy'));if(!isFinite(dy))dy=0;
    tag.style.left=(rowOffL+span.originX+x*span.spanW).toFixed(1)+'px';
    tag.style.top=(rowOffT+dy).toFixed(1)+'px';
  }
}
function resetFreeSectionLabels(scope){
  if(!scope||!scope.querySelectorAll)return;
  var tags=scope.querySelectorAll('.sec-free-host .sec-label-free');
  for(var i=0;i<tags.length;i++){
    tags[i].style.left='0px';
    tags[i].style.top='0px';
  }
}
/* ═══════════ CECP-SONG-EXT v1 END ═══════════ */
