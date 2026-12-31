/* ═══════════ CECP-SCORE-ZOOM v2 BEGIN ═══════════
   原生相册级全屏查看器: 3 槽位水平轮播 + 临界阻尼弹簧 + 惯性回弹 + 鼠标滚轮/触控板 + 原位展开收起。
   两种内容共用一套物理手势:
     ① 移调谱/五线谱(.sw-lb-zoomable): 点谱 -> 克隆谱 DOM 放大(矢量文字与 SVG 随时重栅格化保持清晰);
        谱内点和弦照弹指法图(CECP-CHORD-ENGINE 挂 document 委托)。
     ② 原图图片: 宿主调 window.CecpZoom.openImage(list, idx, origin) 打开; 支持多页横向顺滑翻页。
   本块在以下文件中逐字节相同(权威版本 = shared/score-zoom.js): musiclib/musiclib.js / youth-engine.js
   修改流程: 先改 shared/score-zoom.js, 再同步两处, diff 校验一致。
   公开 API 保持兼容: window.CecpZoom = { openImage: openImage, close: close }。 */
(function(){
  if(typeof document==='undefined'||window.__cecpScoreZoom)return;
  window.__cecpScoreZoom=true;

  var GAP=24;
  var SPRING_K=680;
  var SPRING_C=52.1;

  var overlay=null,bgEl=null,stageEl=null,trackEl=null;
  var topbarEl=null,countEl=null,zoomOutBtn=null,zoomResetBtn=null,zoomInBtn=null,closeBtn=null;
  var prevBtn=null,nextBtn=null,hintEl=null;

  var mode='node',imgList=[],nodeList=[],originList=[],curIdx=0,total=0;
  var lastClose=0,lastCloseWasTouch=false;
  var s=1,tx=0,ty=0,minS=1,maxS=4,trackX=0,bgAlpha=0;
  var vw=1,vh=1,closing=false,uiHidden=false;

  // 3 槽位轮播对象（prev / cur / next），切页仅旋转引用而不重造已解码 DOM
  var slides=[],slotMap={prev:null,cur:null,next:null};

  // 统一 rAF 动画状态：'spring' | 'coast'
  var anim=null,rafId=0,pendingShift=0;
  var vs=0,vx=0,vy=0,vt=0,vbg=0;

  // 指针手势与速度追踪状态
  var pts={},ptOrder=[],hist=[];
  var gestureMode='',pan=null,pinch=null,downInfo=null;
  var dragged=false,hadMultiTouch=false,pendingSwipeSign=0;
  var lastTapTime=0,lastTapX=0,lastTapY=0,singleTapTimer=0;
  var wheelSwipeAccum=0,wheelSwipeTimer=0,wheelLockUntil=0;

  function notifyHost(open){
    if(window.parent&&window.parent!==window){
      try{window.parent.postMessage({type:'cecp-pm-score-zoom',open:!!open},'*');}catch(_){}
    }
  }
  function reducedMotion(){
    try{return !!(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches);}catch(_){return false;}
  }
  function isCoarse(){
    try{return !!(window.matchMedia&&window.matchMedia('(pointer: coarse)').matches);}catch(_){return 'ontouchstart' in window;}
  }
  function injectCss(){
    if(document.getElementById('cecp-scorezoom-css'))return;
    var st=document.createElement('style');st.id='cecp-scorezoom-css';
    st.textContent=[
      '#cecp-scorezoom{position:fixed;inset:0;z-index:2147481000;display:none;overflow:hidden;background:transparent;touch-action:none;-webkit-user-select:none;user-select:none;}',
      '#cecp-scorezoom.open{display:block;}',
      '#cecp-scorezoom .czoom-bg{position:absolute;inset:0;background:rgba(9,12,18,0.96);opacity:0;pointer-events:none;will-change:opacity;}',
      '#cecp-scorezoom .czoom-stage{position:absolute;inset:0;overflow:hidden;touch-action:none;}',
      '#cecp-scorezoom .czoom-track{position:absolute;inset:0;}',
      '#cecp-scorezoom .czoom-track.is-animating{will-change:transform;}',
      '#cecp-scorezoom .czoom-slide{position:absolute;inset:0;overflow:hidden;display:none;}',
      '#cecp-scorezoom .czoom-slide.is-animating{will-change:transform;}',
      '#cecp-scorezoom .czoom-content{position:absolute;top:0;left:0;transform-origin:0 0;width:max-content;box-sizing:border-box;padding:0;cursor:grab;}',
      '#cecp-scorezoom .czoom-content.is-dragging{cursor:grabbing;}',
      '#cecp-scorezoom .czoom-content.is-animating{will-change:transform;}',
      '#cecp-scorezoom .czoom-content.czoom-img{padding:0;}',
      '#cecp-scorezoom .czoom-content.czoom-img img{display:block;max-width:none;-webkit-user-drag:none;user-drag:none;box-shadow:0 16px 48px rgba(0,0,0,.44);border-radius:4px;}',
      '#cecp-scorezoom .czoom-content.czoom-paper{padding:0;}',
      '#cecp-scorezoom .czoom-content.czoom-paper .sw-page,#cecp-scorezoom .czoom-content.czoom-paper .ml-staff-page{margin:0 !important;box-shadow:0 18px 54px rgba(0,0,0,.46) !important;}',
      '#cecp-scorezoom .czoom-topbar{position:absolute;top:calc(10px + var(--ml-safe-top,env(safe-area-inset-top,0px)));left:12px;right:12px;z-index:4;display:flex;align-items:center;justify-content:space-between;gap:8px;pointer-events:none;transition:opacity .2s ease,transform .2s ease;}',
      '#cecp-scorezoom.czoom-ui-hidden .czoom-topbar,#cecp-scorezoom.is-closing .czoom-topbar{opacity:0;transform:translateY(-8px);}',
      '#cecp-scorezoom .czoom-count{pointer-events:auto;min-width:52px;padding:6px 12px;border-radius:999px;background:rgba(16,20,28,.64);border:1px solid rgba(255,255,255,.12);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);color:rgba(255,255,255,.92);font-size:13px;font-weight:600;letter-spacing:.5px;text-align:center;font-family:"Noto Sans SC",ui-sans-serif,sans-serif;visibility:hidden;}',
      '#cecp-scorezoom .czoom-actions{pointer-events:auto;display:flex;align-items:center;gap:2px;padding:4px;border-radius:999px;background:rgba(16,20,28,.64);border:1px solid rgba(255,255,255,.12);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);}',
      '#cecp-scorezoom.czoom-ui-hidden .czoom-count,#cecp-scorezoom.czoom-ui-hidden .czoom-actions,#cecp-scorezoom.is-closing .czoom-count,#cecp-scorezoom.is-closing .czoom-actions{pointer-events:none;}',
      '#cecp-scorezoom .czoom-btn{height:32px;min-width:32px;padding:0 8px;border:none;border-radius:999px;background:transparent;color:#fff;font-size:16px;line-height:1;font-family:"Noto Sans SC",ui-sans-serif,sans-serif;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:background .15s,opacity .15s,transform .1s;-webkit-tap-highlight-color:transparent;}',
      '#cecp-scorezoom .czoom-btn:hover:not(:disabled){background:rgba(255,255,255,.14);}',
      '#cecp-scorezoom .czoom-btn:active:not(:disabled){background:rgba(255,255,255,.24);transform:scale(.94);}',
      '#cecp-scorezoom .czoom-btn:disabled{opacity:.3;cursor:default;}',
      '#cecp-scorezoom .czoom-zoom-reset{min-width:52px;font-size:12px;font-variant-numeric:tabular-nums;color:rgba(255,255,255,.88);}',
      '#cecp-scorezoom .czoom-close{margin-left:2px;background:rgba(255,255,255,.1);font-size:14px;}',
      '#cecp-scorezoom .czoom-nav{position:absolute;top:50%;transform:translateY(-50%);width:42px;height:60px;border:1px solid rgba(255,255,255,.1);border-radius:14px;background:rgba(16,20,28,.48);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);color:#fff;font-size:28px;line-height:1;cursor:pointer;z-index:4;display:none;align-items:center;justify-content:center;transition:opacity .2s,background .15s,transform .12s;-webkit-tap-highlight-color:transparent;}',
      '#cecp-scorezoom .czoom-nav:hover:not(:disabled){background:rgba(16,20,28,.78);}',
      '#cecp-scorezoom .czoom-nav:active:not(:disabled){transform:translateY(-50%) scale(.95);}',
      '#cecp-scorezoom .czoom-nav:disabled{opacity:.22;cursor:default;}',
      '#cecp-scorezoom .czoom-prev{left:12px;}#cecp-scorezoom .czoom-next{right:12px;}',
      '#cecp-scorezoom .czoom-hint{position:absolute;left:16px;right:16px;bottom:calc(12px + var(--ml-safe-bottom,env(safe-area-inset-bottom,0px)));text-align:center;font-size:12px;letter-spacing:.6px;color:rgba(255,255,255,.54);font-family:"Noto Sans SC",ui-sans-serif,sans-serif;pointer-events:none;z-index:4;transition:opacity .2s ease;}',
      '#cecp-scorezoom.czoom-ui-hidden .czoom-nav,#cecp-scorezoom.is-closing .czoom-nav{opacity:0;pointer-events:none;}',
      '#cecp-scorezoom.czoom-ui-hidden .czoom-hint,#cecp-scorezoom.is-closing .czoom-hint{opacity:0;}',
      '@media(max-width:640px){#cecp-scorezoom .czoom-nav{width:34px;height:48px;font-size:24px;}#cecp-scorezoom .czoom-prev{left:6px;}#cecp-scorezoom .czoom-next{right:6px;}#cecp-scorezoom .czoom-zoom-out,#cecp-scorezoom .czoom-zoom-in{display:none;}}',
      '.sw-lb-zoomable{cursor:zoom-in;}'
    ].join('');
    (document.head||document.documentElement).appendChild(st);
  }
  function embedViewport(){
    var css=getComputedStyle(document.documentElement);
    var top=parseFloat(css.getPropertyValue('--cecp-embed-visible-top'));
    var height=parseFloat(css.getPropertyValue('--cecp-embed-visible-height'));
    return isFinite(top)&&isFinite(height)&&height>0?{top:Math.max(0,top),height:height}:null;
  }
  function placeOverlay(){
    if(!overlay)return;
    var box=embedViewport();
    if(box){overlay.style.inset='auto 0 auto 0';overlay.style.top=box.top+'px';overlay.style.height=box.height+'px';}
    else{overlay.style.inset='0';overlay.style.top='';overlay.style.height='';}
    vw=(overlay&&overlay.clientWidth)||window.innerWidth||1;
    vh=(overlay&&overlay.clientHeight)||window.innerHeight||1;
  }
  function isOpen(){return !!(overlay&&overlay.classList.contains('open')&&!closing);}
  function ensure(){
    if(overlay)return;
    injectCss();
    overlay=document.createElement('div');
    overlay.id='cecp-scorezoom';
    overlay.setAttribute('role','dialog');
    overlay.setAttribute('aria-modal','true');
    overlay.innerHTML=
      '<div class="czoom-bg"></div>'+
      '<div class="czoom-stage"><div class="czoom-track"></div></div>'+
      '<div class="czoom-topbar">'+
        '<div class="czoom-count"></div>'+
        '<div class="czoom-actions">'+
          '<button class="czoom-btn czoom-zoom-out" type="button" aria-label="缩小">−</button>'+
          '<button class="czoom-btn czoom-zoom-reset" type="button" aria-label="重置缩放">100%</button>'+
          '<button class="czoom-btn czoom-zoom-in" type="button" aria-label="放大">+</button>'+
          '<button class="czoom-btn czoom-close" type="button" aria-label="关闭">✕</button>'+
        '</div>'+
      '</div>'+
      '<button class="czoom-nav czoom-prev" type="button" aria-label="上一页">‹</button>'+
      '<button class="czoom-nav czoom-next" type="button" aria-label="下一页">›</button>'+
      '<div class="czoom-hint"></div>';

    bgEl=overlay.querySelector('.czoom-bg');
    stageEl=overlay.querySelector('.czoom-stage');
    trackEl=overlay.querySelector('.czoom-track');
    topbarEl=overlay.querySelector('.czoom-topbar');
    countEl=overlay.querySelector('.czoom-count');
    zoomOutBtn=overlay.querySelector('.czoom-zoom-out');
    zoomResetBtn=overlay.querySelector('.czoom-zoom-reset');
    zoomInBtn=overlay.querySelector('.czoom-zoom-in');
    closeBtn=overlay.querySelector('.czoom-close');
    prevBtn=overlay.querySelector('.czoom-prev');
    nextBtn=overlay.querySelector('.czoom-next');
    hintEl=overlay.querySelector('.czoom-hint');

    for(var i=0;i<3;i++){
      var slEl=document.createElement('div');
      slEl.className='czoom-slide';
      var ctEl=document.createElement('div');
      ctEl.className='czoom-content';
      slEl.appendChild(ctEl);
      trackEl.appendChild(slEl);
      slides.push({el:slEl,content:ctEl,index:-1,slot:i-1,natW:1,natH:1,fitS:1,fitTx:0,fitTy:0,ready:false});
    }
    slotMap={prev:slides[0],cur:slides[1],next:slides[2]};

    prevBtn.addEventListener('click',function(e){e.stopPropagation();nav(-1);});
    nextBtn.addEventListener('click',function(e){e.stopPropagation();nav(1);});
    zoomOutBtn.addEventListener('click',function(e){e.stopPropagation();stepZoom(1/1.45);});
    zoomInBtn.addEventListener('click',function(e){e.stopPropagation();stepZoom(1.45);});
    zoomResetBtn.addEventListener('click',function(e){e.stopPropagation();resetZoom();});
    closeBtn.addEventListener('click',function(e){e.stopPropagation();close();});
    bind();
  }

  function applySlideTransform(sl,scale,x,y){
    if(!sl||!sl.content)return;
    sl.content.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+scale+')';
  }
  function applyActive(){
    applySlideTransform(slotMap.cur,s,tx,ty);
    trackEl.style.transform='translate3d('+trackX+'px,0,0)';
    bgEl.style.opacity=String(Math.max(0,Math.min(1,bgAlpha)));
    updateZoomUi();
  }
  function setAnimatingFlag(on){
    var method=on?'add':'remove';
    trackEl.classList[method]('is-animating');
    if(slotMap.cur){
      slotMap.cur.el.classList[method]('is-animating');
      slotMap.cur.content.classList[method]('is-animating');
    }
  }
  function positionSlots(){
    var step=vw+GAP;
    slotMap.prev.slot=-1;
    slotMap.cur.slot=0;
    slotMap.next.slot=1;
    slotMap.prev.el.style.transform='translate3d('+(-step)+'px,0,0)';
    slotMap.cur.el.style.transform='translate3d(0px,0,0)';
    slotMap.next.el.style.transform='translate3d('+step+'px,0,0)';
    slotMap.prev.el.style.display=slotMap.prev.index>=0?'block':'none';
    slotMap.cur.el.style.display=slotMap.cur.index>=0?'block':'none';
    slotMap.next.el.style.display=slotMap.next.index>=0?'block':'none';
  }
  function computeFit(sl){
    if(!sl||!sl.content||sl.index<0)return;
    var ct=sl.content;
    ct.style.transform='none';
    var img=sl.content.querySelector('img');
    if(mode==='image'&&img){
      if(img.naturalWidth>0&&img.naturalHeight>0){
        img.style.width=img.naturalWidth+'px';
        img.style.height=img.naturalHeight+'px';
        sl.natW=img.naturalWidth;
        sl.natH=img.naturalHeight;
        sl.ready=true;
      }else{
        sl.ready=false;
        var oEl=originList[sl.index];
        var ow=(oEl&&(oEl.naturalWidth||oEl.clientWidth))||600;
        var oh=(oEl&&(oEl.naturalHeight||oEl.clientHeight))||848;
        sl.natW=ow>1?ow:600;
        sl.natH=oh>1?oh:848;
        img.style.width=sl.natW+'px';
        img.style.height=sl.natH+'px';
      }
    }else{
      sl.natW=ct.offsetWidth||ct.scrollWidth||1;
      sl.natH=ct.offsetHeight||ct.scrollHeight||1;
      sl.ready=sl.natW>1&&sl.natH>1;
    }
    var padX=vw<640?12:56;
    var padY=vw<640?88:104;
    var f=Math.min((vw-padX)/sl.natW,(vh-padY)/sl.natH);
    if(!(f>0)||!isFinite(f))f=1;
    sl.fitS=f;
    sl.fitTx=(vw-sl.natW*f)/2;
    sl.fitTy=(vh-sl.natH*f)/2;
    if(sl!==slotMap.cur){
      applySlideTransform(sl,sl.fitS,sl.fitTx,sl.fitTy);
    }
  }
  function updateNavUi(){
    var multi=total>1;
    prevBtn.style.display=multi?'flex':'none';
    nextBtn.style.display=multi?'flex':'none';
    prevBtn.disabled=curIdx<=0;
    nextBtn.disabled=curIdx>=total-1;
    countEl.style.visibility=total>0?'visible':'hidden';
    if(total>0)countEl.textContent=(curIdx+1)+' / '+total;
    if(hintEl){
      if(isCoarse()){
        hintEl.textContent=(multi?'左右滑动翻页 · ':'')+'双指/双击缩放 · 下滑关闭';
      }else{
        hintEl.textContent=(multi?'左右箭头/拖动翻页 · ':'')+'滚轮/双击缩放 · 点空白或 Esc 退出';
      }
    }
  }
  function updateZoomUi(){
    if(!slotMap.cur)return;
    var base=slotMap.cur.fitS||1;
    var pct=Math.max(10,Math.round((s/base)*100));
    if(zoomResetBtn)zoomResetBtn.textContent=pct+'%';
    if(zoomOutBtn)zoomOutBtn.disabled=s<=minS*1.01;
    if(zoomInBtn)zoomInBtn.disabled=s>=maxS*0.99;
  }
  function syncActiveLimits(){
    var sl=slotMap.cur;
    minS=sl?sl.fitS:1;
    maxS=Math.max(minS*5,4);
  }
  function clampCoords(sl,scale,x,y){
    if(!sl)return {x:x,y:y};
    var w=sl.natW*scale,h=sl.natH*scale;
    var cx=(w<=vw)?(vw-w)/2:Math.min(0,Math.max(vw-w,x));
    var cy=(h<=vh)?(vh-h)/2:Math.min(0,Math.max(vh-h,y));
    return {x:cx,y:cy};
  }
  function clampPan(){
    var c=clampCoords(slotMap.cur,s,tx,ty);
    tx=c.x;ty=c.y;
  }
  function rubberBand(excess,dim){
    var c=0.55;
    return (excess*c*dim)/(dim+c*Math.abs(excess));
  }
  function populateSlide(sl,idx){
    sl.ready=false;
    sl.content.innerHTML='';
    if(idx<0||idx>=total){
      sl.index=-1;
      sl.el.style.display='none';
      return;
    }
    sl.index=idx;
    sl.el.style.display='block';
    if(mode==='image'){
      sl.content.className='czoom-content czoom-img';
      var img=document.createElement('img');
      img.alt='原图 '+(idx+1);
      img.draggable=false;
      sl.content.appendChild(img);
      var onLoaded=function(){
        if(sl.index!==idx)return;
        computeFit(sl);
        if(sl===slotMap.cur){
          var wasReady=sl.ready;
          syncActiveLimits();
          if(!anim||!closing){
            s=sl.fitS;tx=sl.fitTx;ty=sl.fitTy;
            applyActive();
          }
          if(!wasReady)sl.ready=true;
        }
      };
      img.onload=onLoaded;
      img.src=imgList[idx];
      computeFit(sl);
      return;
    }
    var srcNode=nodeList[idx];
    if(!srcNode){sl.index=-1;sl.el.style.display='none';return;}
    if(srcNode.classList&&(srcNode.classList.contains('sw-page')||srcNode.classList.contains('ml-staff-page'))){
      sl.content.className='czoom-content czoom-paper';
      sl.content.innerHTML=srcNode.outerHTML;
      var innerPage=sl.content.querySelector('.sw-page,.ml-staff-page');
      if(innerPage){
        innerPage.hidden=false;
        innerPage.removeAttribute('hidden');
        innerPage.style.margin='0';
      }
    }else{
      sl.content.className=('czoom-content '+srcNode.className).replace(/\bsw-lb-zoomable\b/g,'').replace(/\bsw-lb\b/g,'').replace(/\s+/g,' ').trim();
      sl.content.innerHTML=srcNode.innerHTML;
    }
    var zls=sl.content.querySelectorAll('.sw-lb-zoomable');
    for(var zi=0;zi<zls.length;zi++)zls[zi].classList.remove('sw-lb-zoomable');
    var inks=sl.content.querySelectorAll('.cecp-ink-layer');
    for(var ii=0;ii<inks.length;ii++)inks[ii].parentNode.removeChild(inks[ii]);
    computeFit(sl);
  }
  function preloadNeighbors(){
    if(mode!=='image')return;
    [curIdx-2,curIdx+2].forEach(function(idx){
      if(idx>=0&&idx<total&&imgList[idx]){var im=new Image();im.src=imgList[idx];}
    });
  }
  function rebuildSlides(){
    populateSlide(slotMap.prev,curIdx-1);
    populateSlide(slotMap.cur,curIdx);
    populateSlide(slotMap.next,curIdx+1);
    positionSlots();
    syncActiveLimits();
    if(slotMap.cur){
      s=slotMap.cur.fitS;tx=slotMap.cur.fitTx;ty=slotMap.cur.fitTy;
    }
    trackX=0;
    applyActive();
    preloadNeighbors();
  }
  function commitSlideShift(dir){
    if(!dir||(curIdx+dir<0)||(curIdx+dir>=total))return;
    curIdx+=dir;
    if(dir>0){
      var recycledPrev=slotMap.prev;
      slotMap.prev=slotMap.cur;
      slotMap.cur=slotMap.next;
      slotMap.next=recycledPrev;
      applySlideTransform(slotMap.prev,slotMap.prev.fitS,slotMap.prev.fitTx,slotMap.prev.fitTy);
      populateSlide(slotMap.next,curIdx+1);
    }else{
      var recycledNext=slotMap.next;
      slotMap.next=slotMap.cur;
      slotMap.cur=slotMap.prev;
      slotMap.prev=recycledNext;
      applySlideTransform(slotMap.next,slotMap.next.fitS,slotMap.next.fitTx,slotMap.next.fitTy);
      populateSlide(slotMap.prev,curIdx-1);
    }
    pendingShift=0;
    trackX=0;
    positionSlots();
    syncActiveLimits();
    s=slotMap.cur.fitS;tx=slotMap.cur.fitTx;ty=slotMap.cur.fitTy;
    uiHidden=false;
    overlay.classList.remove('czoom-ui-hidden');
    applyActive();
    updateNavUi();
    preloadNeighbors();
  }

  function stopAnim(){
    if(rafId){cancelAnimationFrame(rafId);rafId=0;}
    if(pendingShift){
      var ps=pendingShift;pendingShift=0;
      commitSlideShift(ps);
    }
    anim=null;
    vs=0;vx=0;vy=0;vt=0;vbg=0;
    setAnimatingFlag(false);
  }
  function tick(now){
    if(!anim){rafId=0;setAnimatingFlag(false);return;}
    var dt=Math.min(0.032,Math.max(0.004,(now-anim.last)/1000));
    anim.last=now;
    var sl=slotMap.cur;
    if(anim.kind==='coast'){
      var friction=Math.pow(0.92,dt*60);
      tx+=vx*1000*dt;
      ty+=vy*1000*dt;
      vx*=friction;
      vy*=friction;
      var cl=clampCoords(sl,s,tx,ty);
      if(Math.abs(tx-cl.x)>0.5||Math.abs(ty-cl.y)>0.5){
        tx=cl.x+(tx-cl.x)*0.45;
        ty=cl.y+(ty-cl.y)*0.45;
        springTo(s,cl.x,cl.y,0,1,null,{vx:vx*0.5,vy:vy*0.5});
        return;
      }
      applyActive();
      if(Math.hypot(vx,vy)<0.035){
        stopAnim();
        clampPan();
        applyActive();
        return;
      }
      rafId=requestAnimationFrame(tick);
      return;
    }

    // 临界阻尼弹簧 (x, y, scale, trackX, bgAlpha)
    var k=anim.k||SPRING_K,c=anim.c||SPRING_C;
    function stepAxis(val,target,vel){
      var f=-k*(val-target)-c*vel;
      var nv=vel+f*dt;
      return {val:val+nv*dt,vel:nv};
    }
    var rs=stepAxis(s,anim.ts,vs);s=rs.val;vs=rs.vel;
    var rx=stepAxis(tx,anim.tx,vx);tx=rx.val;vx=rx.vel;
    var ry=stepAxis(ty,anim.ty,vy);ty=ry.val;vy=ry.vel;
    var rt=stepAxis(trackX,anim.tt,vt);trackX=rt.val;vt=rt.vel;
    var rb=stepAxis(bgAlpha,anim.tbg,vbg);bgAlpha=rb.val;vbg=rb.vel;
    applyActive();

    var settled=
      Math.abs(s-anim.ts)<0.002&&Math.abs(vs)<0.02&&
      Math.abs(tx-anim.tx)<1.2&&Math.abs(vx)<24&&
      Math.abs(ty-anim.ty)<1.2&&Math.abs(vy)<24&&
      Math.abs(trackX-anim.tt)<1.2&&Math.abs(vt)<24&&
      Math.abs(bgAlpha-anim.tbg)<0.015&&Math.abs(vbg)<0.12;
    if(settled){
      s=anim.ts;tx=anim.tx;ty=anim.ty;trackX=anim.tt;bgAlpha=anim.tbg;
      var done=anim.onDone;
      pendingShift=0;
      anim=null;rafId=0;vs=vx=vy=vt=vbg=0;
      setAnimatingFlag(false);
      applyActive();
      if(done)done();
      return;
    }
    rafId=requestAnimationFrame(tick);
  }
  function springTo(ts,txTarget,tyTarget,ttTarget,tbgTarget,onDone,opts){
    if(rafId){cancelAnimationFrame(rafId);rafId=0;}
    opts=opts||{};
    if(reducedMotion()){
      pendingShift=0;anim=null;vs=vx=vy=vt=vbg=0;
      s=ts;tx=txTarget;ty=tyTarget;trackX=ttTarget;bgAlpha=tbgTarget;
      setAnimatingFlag(false);
      applyActive();
      if(onDone)onDone();
      return;
    }
    if(opts.vx!==undefined)vx=opts.vx;
    if(opts.vy!==undefined)vy=opts.vy;
    if(opts.vt!==undefined)vt=opts.vt;
    if(opts.vs!==undefined)vs=opts.vs;
    anim={
      kind:'spring',
      ts:ts,tx:txTarget,ty:tyTarget,tt:ttTarget,tbg:tbgTarget,
      k:opts.k||SPRING_K,c:opts.c||SPRING_C,
      isWheel:!!opts.isWheel,
      onDone:onDone||null,
      last:performance.now()
    };
    setAnimatingFlag(true);
    rafId=requestAnimationFrame(tick);
  }
  function zoomTo(targetS,cx,cy,instant){
    var sl=slotMap.cur;if(!sl)return;
    var ns=Math.max(minS,Math.min(maxS,targetS));
    var ratio=ns/(s||1);
    var ntx=cx-(cx-tx)*ratio;
    var nty=cy-(cy-ty)*ratio;
    var cl=clampCoords(sl,ns,ntx,nty);
    if(instant){
      stopAnim();
      s=ns;tx=cl.x;ty=cl.y;applyActive();
    }else{
      springTo(ns,cl.x,cl.y,0,1);
    }
  }
  function stepZoom(mult){
    zoomTo(s*mult,vw/2,vh/2,false);
  }
  function resetZoom(){
    var sl=slotMap.cur;if(!sl)return;
    springTo(sl.fitS,sl.fitTx,sl.fitTy,0,1);
  }

  function recordPt(x,y){
    var now=performance.now();
    hist.push({x:x,y:y,t:now});
    while(hist.length>8||(hist.length>1&&now-hist[0].t>90))hist.shift();
  }
  function releaseVelocity(){
    if(hist.length<2)return {vx:0,vy:0};
    var now=performance.now(),last=hist[hist.length-1];
    if(now-last.t>75)return {vx:0,vy:0};
    var first=hist[0];
    var dt=(last.t-first.t)/1000;
    if(dt<=0.004)return {vx:0,vy:0};
    return {vx:(last.x-first.x)/dt,vy:(last.y-first.y)/dt}; // px/s
  }

  function getOriginBox(idx){
    var el=originList[idx];
    if(!el||!el.getBoundingClientRect||!el.isConnected)return null;
    var r=el.getBoundingClientRect();
    if(!(r.width>20&&r.height>20))return null;
    if(r.bottom<0||r.top>window.innerHeight||r.right<0||r.left>window.innerWidth)return null;
    var ovRect=overlay.getBoundingClientRect();
    return {left:r.left-ovRect.left,top:r.top-ovRect.top,width:r.width,height:r.height};
  }
  function playOpenAnim(){
    var sl=slotMap.cur;if(!sl)return;
    var box=sl.ready?getOriginBox(curIdx):null;
    var ratioOk=false;
    if(box){
      var br=box.width/box.height,nr=sl.natW/sl.natH;
      if(Math.abs(br-nr)/(nr||1)<0.28)ratioOk=true;
    }
    if(box&&ratioOk&&!reducedMotion()){
      s=box.width/(sl.natW||1);
      tx=box.left;
      ty=box.top;
      bgAlpha=0;
      applyActive();
      springTo(sl.fitS,sl.fitTx,sl.fitTy,0,1,null,{k:680,c:52.1});
    }else if(!reducedMotion()){
      s=sl.fitS*0.92;
      tx=sl.fitTx+(sl.natW*(sl.fitS-s))/2;
      ty=sl.fitTy+(sl.natH*(sl.fitS-s))/2;
      bgAlpha=0;
      applyActive();
      springTo(sl.fitS,sl.fitTx,sl.fitTy,0,1,null,{k:680,c:52.1});
    }else{
      s=sl.fitS;tx=sl.fitTx;ty=sl.fitTy;bgAlpha=1;
      applyActive();
    }
  }
  function finishClose(){
    if(!overlay)return;
    stopAnim();
    closing=false;
    overlay.style.pointerEvents='';
    overlay.classList.remove('open','is-closing','czoom-ui-hidden');
    document.documentElement.style.overflow='';
    pts={};ptOrder=[];hist=[];pan=pinch=downInfo=null;gestureMode='';pendingSwipeSign=0;
    clearTimeout(singleTapTimer);singleTapTimer=0;
    notifyHost(false);
  }
  function close(dismissOpts){
    if(!overlay||!overlay.classList.contains('open')||closing)return;
    lastClose=Date.now();
    closing=true;
    overlay.style.pointerEvents='none';
    overlay.classList.add('is-closing');
    clearTimeout(singleTapTimer);singleTapTimer=0;
    var sl=slotMap.cur;
    if(dismissOpts&&dismissOpts.dismiss){
      var vOff=dismissOpts.vy||0;
      springTo(s*0.94,tx,ty+48,0,0,finishClose,{vx:dismissOpts.vx||0,vy:vOff,k:680,c:52.1});
      return;
    }
    var box=(sl&&sl.ready)?getOriginBox(curIdx):null;
    var ratioOk=false;
    if(box&&sl){
      var br=box.width/box.height,nr=sl.natW/sl.natH;
      if(Math.abs(br-nr)/(nr||1)<0.28)ratioOk=true;
    }
    if(box&&ratioOk&&!reducedMotion()){
      springTo(box.width/(sl.natW||1),box.left,box.top,0,0,finishClose,{k:680,c:52.1});
    }else if(sl&&!reducedMotion()){
      var ts=sl.fitS*0.92;
      var ttx=sl.fitTx+(sl.natW*(sl.fitS-ts))/2;
      var tty=sl.fitTy+(sl.natH*(sl.fitS-ts))/2;
      springTo(ts,ttx,tty,0,0,finishClose,{k:680,c:52.1});
    }else{
      finishClose();
    }
  }

  function renderNodeInit(){
    rebuildSlides();
    updateNavUi();
    playOpenAnim();
  }
  function open(src){
    ensure();
    if(closing)finishClose();
    var root=(src.closest&&src.closest('#music-library,#ym-root'))||document.body;
    if(overlay.parentNode!==root)root.appendChild(overlay);
    mode='node';imgList=[];nodeList=[];originList=[];curIdx=0;total=0;uiHidden=false;
    var pg=src.closest&&src.closest('.sw-page,.ml-staff-page');
    if(pg){
      var pagesHost=pg.closest&&pg.closest('.sw-pages-host,.ml-staff-surface');
      if(pagesHost){
        var selector=pg.classList.contains('ml-staff-page')?'.ml-staff-page':'.sw-page';
        nodeList=Array.prototype.slice.call(pagesHost.querySelectorAll(selector));
        curIdx=Math.max(0,nodeList.indexOf(pg));
      }else{
        nodeList=[pg];curIdx=0;
      }
      originList=nodeList.slice();
    }else{
      nodeList=[src];curIdx=0;originList=[src];
    }
    total=nodeList.length;
    if(!total)return;
    overlay.classList.remove('is-closing','czoom-ui-hidden');
    placeOverlay();
    overlay.classList.add('open');
    document.documentElement.style.overflow='hidden';
    notifyHost(true);
    renderNodeInit();
  }
  function openImage(list,idx,origins){
    if(closing)finishClose();
    if(lastCloseWasTouch&&(Date.now()-lastClose<360))return;
    var imgs=(list||[]).filter(Boolean);
    if(!imgs.length)return;
    ensure();
    if(overlay.parentNode!==document.body)document.body.appendChild(overlay);
    mode='image';imgList=imgs;nodeList=[];
    curIdx=Math.max(0,Math.min(imgs.length-1,idx||0));
    total=imgs.length;
    uiHidden=false;
    if(Array.isArray(origins)){
      originList=origins.slice();
    }else if(origins&&origins.getBoundingClientRect){
      originList=[];originList[curIdx]=origins;
    }else{
      originList=[];
    }
    overlay.classList.remove('is-closing','czoom-ui-hidden');
    placeOverlay();
    overlay.classList.add('open');
    document.documentElement.style.overflow='hidden';
    notifyHost(true);
    rebuildSlides();
    updateNavUi();
    playOpenAnim();
  }

  function nav(d){
    if(!isOpen()||total<2)return;
    if(pendingShift){
      stopAnim();
    }
    var targetIdx=curIdx+d;
    if(targetIdx<0||targetIdx>=total){
      // 边界轻弹提示到头了
      var nudge=d<0?28:-28;
      trackX=nudge;
      springTo(slotMap.cur.fitS,slotMap.cur.fitTx,slotMap.cur.fitTy,0,1);
      return;
    }
    var destX=-d*(vw+GAP);
    pendingShift=d;
    springTo(slotMap.cur.fitS,slotMap.cur.fitTx,slotMap.cur.fitTy,destX,1,function(){
      commitSlideShift(d);
    });
  }

  function d2(a,b){return Math.hypot(a.x-b.x,a.y-b.y);}
  function mid(a,b){return {x:(a.x+b.x)/2,y:(a.y+b.y)/2};}

  function bind(){
    overlay.addEventListener('gesturestart',function(e){e.preventDefault();},{passive:false});
    overlay.addEventListener('gesturechange',function(e){e.preventDefault();},{passive:false});

    overlay.addEventListener('pointerdown',function(e){
      if(closing)return;
      if(e.pointerType==='mouse'&&e.button!==0)return;
      var t=e.target;
      if(t&&t.closest&&(t.closest('.czoom-topbar')||t.closest('.czoom-nav')||t.closest('.p-chord:not(.empty)'))){
        return;
      }
      if(overlay.setPointerCapture)try{overlay.setPointerCapture(e.pointerId);}catch(_){}
      stopAnim();
      var x=e.clientX,y=e.clientY;
      pts[e.pointerId]={x:x,y:y};
      if(ptOrder.indexOf(e.pointerId)<0)ptOrder.push(e.pointerId);

      if(ptOrder.length===1){
        hist=[];recordPt(x,y);
        gestureMode='';dragged=false;hadMultiTouch=false;pendingSwipeSign=0;
        pan={x:x,y:y,tx:tx,ty:ty,trackX:trackX};
        downInfo={x:x,y:y,t:performance.now(),target:t,pointerType:e.pointerType};
        if(slotMap.cur&&slotMap.cur.content)slotMap.cur.content.classList.add('is-dragging');
      }else if(ptOrder.length>=2){
        hadMultiTouch=true;
        gestureMode='pinch';
        var p1=pts[ptOrder[0]],p2=pts[ptOrder[1]];
        var m=mid(p1,p2),r=overlay.getBoundingClientRect();
        var mx=m.x-r.left,my=m.y-r.top;
        pinch={
          d:Math.max(4,d2(p1,p2)),
          s:s,
          ax:(mx-tx)/(s||1),
          ay:(my-ty)/(s||1)
        };
      }
    });

    overlay.addEventListener('pointermove',function(e){
      if(!pts[e.pointerId]||closing)return;
      pts[e.pointerId]={x:e.clientX,y:e.clientY};

      if(ptOrder.length>=2&&pinch){
        e.preventDefault();
        var p1=pts[ptOrder[0]],p2=pts[ptOrder[1]];
        var m=mid(p1,p2),r=overlay.getBoundingClientRect();
        var mx=m.x-r.left,my=m.y-r.top;
        var rawS=pinch.s*(d2(p1,p2)/pinch.d);
        var ns=rawS;
        if(rawS<minS)ns=minS-rubberBand(minS-rawS,minS*0.65);
        else if(rawS>maxS)ns=maxS+rubberBand(rawS-maxS,maxS*0.4);
        ns=Math.max(minS*0.45,Math.min(maxS*1.35,ns));
        s=ns;
        tx=mx-pinch.ax*ns;
        ty=my-pinch.ay*ns;
        applyActive();
        return;
      }

      if(ptOrder.length===1&&pan){
        var dx=e.clientX-pan.x,dy=e.clientY-pan.y;
        recordPt(e.clientX,e.clientY);
        if(!dragged&&Math.hypot(dx,dy)<=6)return;
        if(!dragged){
          dragged=true;
          clearTimeout(singleTapTimer);singleTapTimer=0;
          var sl=slotMap.cur,atFit=sl?(s<=sl.fitS*1.03):true;
          if(atFit){
            if(total>1&&Math.abs(dx)>Math.abs(dy)*1.15)gestureMode='swipe';
            else if(dy>0&&Math.abs(dy)>Math.abs(dx)*1.25)gestureMode='dismiss';
            else if(total>1&&Math.abs(dx)>=Math.abs(dy))gestureMode='swipe';
            else gestureMode='pan';
          }else{
            gestureMode='pan';
          }
        }
        e.preventDefault();
        var slCur=slotMap.cur;
        if(gestureMode==='swipe'){
          var rawTrack=(pan.trackX||0)+dx;
          if((curIdx===0&&rawTrack>0)||(curIdx>=total-1&&rawTrack<0)){
            trackX=(rawTrack>0?1:-1)*rubberBand(Math.abs(rawTrack),vw*0.55);
          }else{
            trackX=rawTrack;
          }
          applyActive();
        }else if(gestureMode==='dismiss'){
          var pdy=Math.max(0,dy);
          var shrink=Math.max(0.72,1-pdy/(vh*1.8));
          var ds=slCur.fitS*shrink;
          s=ds;
          tx=slCur.fitTx+dx*0.85+(slCur.natW*(slCur.fitS-ds))/2;
          ty=slCur.fitTy+pdy+(slCur.natH*(slCur.fitS-ds))/2;
          bgAlpha=Math.max(0.12,1-pdy/(vh*0.65));
          if(!uiHidden){uiHidden=true;overlay.classList.add('czoom-ui-hidden');}
          applyActive();
        }else if(gestureMode==='pan'){
          var rawTx=pan.tx+dx,rawTy=pan.ty+dy;
          var cl=clampCoords(slCur,s,rawTx,rawTy);
          var exX=rawTx-cl.x,exY=rawTy-cl.y;
          tx=exX?(cl.x+(exX>0?1:-1)*rubberBand(Math.abs(exX),vw*0.35)):rawTx;
          ty=exY?(cl.y+(exY>0?1:-1)*rubberBand(Math.abs(exY),vh*0.35)):rawTy;
          // 放大态滑到左/右边界继续推超过 16px，无缝转成水平切页
          if(total>1&&Math.abs(exX)>16&&Math.abs(dx)>Math.abs(dy)*1.2){
            var overX=exX>0?(exX-16):(exX+16);
            if((curIdx===0&&overX>0)||(curIdx>=total-1&&overX<0)){
              trackX=(overX>0?1:-1)*rubberBand(Math.abs(overX),vw*0.55);
            }else{
              trackX=overX;
            }
            tx=cl.x;
          }else{
            trackX=0;
          }
          applyActive();
        }
      }
    });

    function onEnd(e){
      if(!pts[e.pointerId])return;
      delete pts[e.pointerId];
      var idx=ptOrder.indexOf(e.pointerId);
      if(idx>=0)ptOrder.splice(idx,1);
      if(slotMap.cur&&slotMap.cur.content)slotMap.cur.content.classList.remove('is-dragging');

      // 双指抬剩单指：立刻重新锚定剩余手指，防止画面跳变
      if(ptOrder.length===1){
        pinch=null;
        var rem=pts[ptOrder[0]];
        pan={x:rem.x,y:rem.y,tx:tx,ty:ty,trackX:trackX};
        gestureMode='pan';dragged=true;hist=[];recordPt(rem.x,rem.y);
        return;
      }
      if(ptOrder.length>0)return;

      pinch=null;pan=null;
      var sl=slotMap.cur;
      var v=releaseVelocity();

      if(gestureMode==='swipe'&&sl){
        var proj=trackX+v.vx*0.14;
        var dir=0;
        if((proj<-vw*0.28||trackX<-vw*0.24||(v.vx<-350&&trackX<-18))&&curIdx<total-1)dir=1;
        else if((proj>vw*0.28||trackX>vw*0.24||(v.vx>350&&trackX>18))&&curIdx>0)dir=-1;
        if(dir!==0){
          pendingShift=dir;
          springTo(sl.fitS,sl.fitTx,sl.fitTy,-dir*(vw+GAP),1,function(){
            commitSlideShift(dir);
          },{vt:v.vx});
        }else{
          springTo(sl.fitS,sl.fitTx,sl.fitTy,0,1,null,{vt:v.vx});
        }
        gestureMode='';downInfo=null;return;
      }

      if(gestureMode==='dismiss'&&sl){
        var movedY=ty-sl.fitTy;
        if(movedY>Math.min(130,vh*0.2)||(v.vy>450&&movedY>36)){
          lastCloseWasTouch=downInfo?downInfo.pointerType!=='mouse':false;
          close({dismiss:true,vx:v.vx,vy:v.vy});
        }else{
          uiHidden=false;overlay.classList.remove('czoom-ui-hidden');
          springTo(sl.fitS,sl.fitTx,sl.fitTy,0,1,null,{vx:v.vx,vy:v.vy});
        }
        gestureMode='';downInfo=null;return;
      }

      if((gestureMode==='pan'||hadMultiTouch)&&sl){
        if(Math.abs(trackX)>1){
          var panProj=trackX+v.vx*0.14,pdir=0;
          if((panProj<-vw*0.26||trackX<-vw*0.22||(v.vx<-350&&trackX<-18))&&curIdx<total-1)pdir=1;
          else if((panProj>vw*0.26||trackX>vw*0.22||(v.vx>350&&trackX>18))&&curIdx>0)pdir=-1;
          if(pdir!==0){
            pendingShift=pdir;
            var clEnd=clampCoords(sl,s,tx,ty);
            springTo(s,clEnd.x,clEnd.y,-pdir*(vw+GAP),1,function(){
              commitSlideShift(pdir);
            },{vt:v.vx});
            gestureMode='';downInfo=null;return;
          }
        }
        var clampedS=Math.max(minS,Math.min(maxS,s));
        var clp=clampCoords(sl,clampedS,tx,ty);
        if(Math.abs(clampedS-s)>0.002||Math.abs(tx-clp.x)>0.5||Math.abs(ty-clp.y)>0.5||Math.abs(trackX)>0.5){
          var adjTx=tx,adjTy=ty;
          if(Math.abs(clampedS-s)>0.002){
            var mCx=vw/2,mCy=vh/2,rScale=clampedS/(s||1);
            adjTx=mCx-(mCx-tx)*rScale;adjTy=mCy-(mCy-ty)*rScale;
          }
          var fClp=clampCoords(sl,clampedS,adjTx,adjTy);
          springTo(clampedS,fClp.x,fClp.y,0,1,null,{vx:v.vx*0.45,vy:v.vy*0.45});
        }else if(Math.hypot(v.vx,v.vy)>85){
          vx=v.vx/1000;vy=v.vy/1000;
          anim={kind:'coast',last:performance.now()};
          setAnimatingFlag(true);
          rafId=requestAnimationFrame(tick);
        }else{
          clampPan();applyActive();
        }
        gestureMode='';downInfo=null;return;
      }

      // 干净单击 / 双击判别
      if(downInfo&&!dragged&&!hadMultiTouch&&sl){
        var dtTap=performance.now()-downInfo.t;
        var moveTap=Math.hypot(e.clientX-downInfo.x,e.clientY-downInfo.y);
        var tgt=downInfo.target;
        var touchType=downInfo.pointerType!=='mouse';
        if(moveTap<8&&dtTap<340){
          if(tgt&&tgt.closest&&tgt.closest('.p-chord:not(.empty)')){
            downInfo=null;gestureMode='';return;
          }
          var cRect=sl.content.getBoundingClientRect();
          var inContent=e.clientX>=cRect.left&&e.clientX<=cRect.right&&e.clientY>=cRect.top&&e.clientY<=cRect.bottom;
          if(!inContent){
            clearTimeout(singleTapTimer);singleTapTimer=0;
            lastCloseWasTouch=touchType;
            close();
            downInfo=null;gestureMode='';return;
          }
          var nowTap=performance.now();
          var rOv=overlay.getBoundingClientRect();
          var tapCx=e.clientX-rOv.left,tapCy=e.clientY-rOv.top;
          if(nowTap-lastTapTime<280&&Math.hypot(e.clientX-lastTapX,e.clientY-lastTapY)<40){
            clearTimeout(singleTapTimer);singleTapTimer=0;lastTapTime=0;
            if(s>sl.fitS*1.08){
              resetZoom();
            }else{
              var targetZoom=Math.min(maxS,Math.max(sl.fitS*2.35,(vw-16)/(sl.natW||1)));
              zoomTo(targetZoom,tapCx,tapCy,false);
            }
          }else{
            lastTapTime=nowTap;lastTapX=e.clientX;lastTapY=e.clientY;
            clearTimeout(singleTapTimer);
            singleTapTimer=setTimeout(function(){
              singleTapTimer=0;
              if(!isOpen()||!slotMap.cur)return;
              if(s>slotMap.cur.fitS*1.05){
                uiHidden=!uiHidden;
                overlay.classList.toggle('czoom-ui-hidden',uiHidden);
              }else{
                lastCloseWasTouch=touchType;
                close();
              }
            },280);
          }
        }
      }
      gestureMode='';downInfo=null;
    }

    overlay.addEventListener('pointerup',onEnd);
    overlay.addEventListener('pointercancel',onEnd);

    overlay.addEventListener('wheel',function(e){
      if(!isOpen()||!slotMap.cur)return;
      e.preventDefault();
      var sl=slotMap.cur;
      var rOv=overlay.getBoundingClientRect();
      var cx=e.clientX-rOv.left,cy=e.clientY-rOv.top;

      if(e.ctrlKey){
        stopAnim();
        var cf=Math.min(1.35,Math.max(0.75,Math.exp(-e.deltaY*0.01)));
        zoomTo(s*cf,cx,cy,true);
        return;
      }

      var atFit=s<=sl.fitS*1.03;
      if(atFit){
        if(total>1&&Math.abs(e.deltaX)>Math.abs(e.deltaY)*1.25&&Math.abs(e.deltaX)>4){
          stopAnim();
          if(Date.now()<wheelLockUntil)return;
          wheelSwipeAccum+=e.deltaX;
          clearTimeout(wheelSwipeTimer);
          wheelSwipeTimer=setTimeout(function(){wheelSwipeAccum=0;},220);
          if(Math.abs(wheelSwipeAccum)>45){
            var wDir=wheelSwipeAccum>0?1:-1;
            wheelSwipeAccum=0;
            wheelLockUntil=Date.now()+420;
            nav(wDir);
          }
          return;
        }
        var zf=Math.min(1.28,Math.max(0.78,Math.exp(-e.deltaY*0.0022)));
        var baseS=(anim&&anim.kind==='spring'&&anim.isWheel)?anim.ts:s;
        var targetS=Math.max(minS,Math.min(maxS,baseS*zf));
        var ratioW=targetS/(s||1);
        var clW=clampCoords(sl,targetS,cx-(cx-tx)*ratioW,cy-(cy-ty)*ratioW);
        springTo(targetS,clW.x,clW.y,0,1,null,{k:420,c:41,isWheel:true});
        return;
      }

      // 放大状态下区分离散鼠标滚轮（平滑缩放到光标）与触控板双指滑动（1:1 平移）
      var isMouseWheel=e.deltaMode!==0||(e.deltaX===0&&Math.abs(e.deltaY)>=48&&Math.abs(e.wheelDeltaY||0)%120===0);
      if(isMouseWheel){
        var mzf=Math.min(1.28,Math.max(0.78,Math.exp(-e.deltaY*0.0022)));
        var mBase=(anim&&anim.kind==='spring'&&anim.isWheel)?anim.ts:s;
        var mTarget=Math.max(minS,Math.min(maxS,mBase*mzf));
        var mRatio=mTarget/(s||1);
        var mCl=clampCoords(sl,mTarget,cx-(cx-tx)*mRatio,cy-(cy-ty)*mRatio);
        springTo(mTarget,mCl.x,mCl.y,0,1,null,{k:420,c:41,isWheel:true});
      }else{
        stopAnim();
        tx-=e.deltaX;ty-=e.deltaY;
        clampPan();
        applyActive();
      }
    },{passive:false});
  }

  document.addEventListener('click',function(e){
    if(overlay&&overlay.classList.contains('open'))return;
    if(lastCloseWasTouch&&(Date.now()-lastClose<360))return;
    var t=e.target;if(!t||!t.closest)return;
    if(t.closest('.p-chord:not(.empty)'))return;
    /* CECP-SCORE-INK: 正在用笔/荧光笔/橡皮时，点谱是「画」不是「放大」。 */
    if(t.classList&&t.classList.contains('cecp-ink-layer'))return;
    var box=t.closest('.sw-lb-zoomable');
    if(box){
      var ink=box.querySelector('.cecp-ink-layer');
      if(ink&&getComputedStyle(ink).pointerEvents!=='none')return;
    }
    if(box&&box.textContent.trim()){
      var clickedPg=t.closest('.ml-staff-page,.sw-page');
      open(clickedPg&&box.contains(clickedPg)?clickedPg:box);
    }
  },false);

  document.addEventListener('keydown',function(e){
    if(!isOpen())return;
    if(e.key==='Escape'){e.preventDefault();close();}
    else if(e.key==='ArrowLeft'){e.preventDefault();nav(-1);}
    else if(e.key==='ArrowRight'){e.preventDefault();nav(1);}
    else if(e.key==='+'||e.key==='='){e.preventDefault();stepZoom(1.45);}
    else if(e.key==='-'||e.key==='_'){e.preventDefault();stepZoom(1/1.45);}
    else if(e.key==='0'){e.preventDefault();resetZoom();}
  });

  function handleViewportResize(){
    if(!overlay||!overlay.classList.contains('open')||closing)return;
    var oldFit=(slotMap.cur&&slotMap.cur.fitS)||1;
    var ratio=(s||oldFit)/oldFit;
    placeOverlay();
    [slotMap.prev,slotMap.cur,slotMap.next].forEach(computeFit);
    positionSlots();
    syncActiveLimits();
    s=Math.max(minS,Math.min(maxS,slotMap.cur.fitS*ratio));
    if(s<=slotMap.cur.fitS*1.02){
      s=slotMap.cur.fitS;tx=slotMap.cur.fitTx;ty=slotMap.cur.fitTy;
    }else{
      clampPan();
    }
    applyActive();
  }
  window.addEventListener('cecp-pm-viewport-change',handleViewportResize);
  window.addEventListener('resize',handleViewportResize);

  window.CecpZoom={openImage:openImage,close:close};
})();
/* ═══════════ CECP-SCORE-ZOOM v2 END ═══════════ */
