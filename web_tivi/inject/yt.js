/* Lấy từ app TV Android (Scripts.kt): tự bỏ qua quảng cáo YouTube + không để video bị tắt tiếng. Nạp vào khung YouTube của Tivi.exe. */
window.__wbAdSkip=true;
(function(){
 if(window.__wbYtInstalled)return; window.__wbYtInstalled=true;
 if(typeof window.__wbAdSkip==='undefined')window.__wbAdSkip=true;
 var HIDE='.ytp-ad-overlay-container,.ytp-ad-text-overlay,.ytp-ad-image-overlay,.video-ads,#player-ads,ytd-promoted-sparkles-web-renderer,ytd-display-ad-renderer,ytd-in-feed-ad-layout-renderer,ytd-ad-slot-renderer,ytm-promoted-sparkles-web-renderer,ytm-companion-ad-renderer,ytm-promoted-video-renderer{display:none!important}';
 var SKIP=['.ytp-ad-skip-button','.ytp-ad-skip-button-modern','.ytp-skip-ad-button','.videoAdUiSkipButton','.ytp-ad-skip-button-container button','.ytp-skip-ad button'];
 var mutedByUs=false,fastByUs=false;
 // Nhớ cờ "đã tắt tiếng do quảng cáo" qua các lần nạp trang (bấm Lùi nạp lại trang): nếu không thì cờ mất, video sau đó bị YouTube giữ im lặng
 try{ mutedByUs=sessionStorage.getItem('__wbMuted')==='1'; }catch(e){}
 function tick(){
  try{
   var on=window.__wbAdSkip!==false;
   var st=document.getElementById('__wb_adcss');
   if(on&&!st&&document.documentElement){st=document.createElement('style');st.id='__wb_adcss';st.textContent=HIDE;document.documentElement.appendChild(st);}
   else if(!on&&st){st.parentNode.removeChild(st);}
   var v=document.querySelector('video.html5-main-video')||document.querySelector('video');
   var p=document.querySelector('.html5-video-player');
   var ad=!!(p&&(p.classList.contains('ad-showing')||p.classList.contains('ad-interrupting')));
   if(on&&ad){
    for(var i=0;i<SKIP.length;i++){var b=document.querySelector(SKIP[i]);if(b)b.click();}
    if(v){
     if(!v.muted){v.muted=true;mutedByUs=true;try{sessionStorage.setItem('__wbMuted','1')}catch(e){}}
     if(v.duration&&isFinite(v.duration)){v.currentTime=v.duration;}else{v.playbackRate=16;fastByUs=true;}
    }
   }else if(v){
    if(mutedByUs){
     try{var mp=document.getElementById('movie_player'); if(mp&&mp.unMute) mp.unMute();}catch(e){}
     v.muted=false;mutedByUs=false;try{sessionStorage.removeItem('__wbMuted')}catch(e){}
    }
    if(fastByUs){v.playbackRate=1;fastByUs=false;}
   }
  }catch(e){}
 }
 setInterval(tick,250);
})();
(function(){
 if(window.__wbNoMute) return; window.__wbNoMute=true;
 function watching(){ var p=location.pathname; return p.indexOf('/watch')===0||p.indexOf('/shorts')===0; }
 function adShowing(){ var p=document.querySelector('.html5-video-player'); return !!(p&&(p.classList.contains('ad-showing')||p.classList.contains('ad-interrupting'))); }
 function fix(v){
   try{
     if(!v||!watching()||adShowing()) return;
     var mp=document.getElementById('movie_player');
     if(v.muted||(mp&&mp.isMuted&&mp.isMuted())){ if(mp&&mp.unMute) mp.unMute(); v.muted=false; }
     if(v.volume===0){ if(mp&&mp.setVolume) mp.setVolume(100); v.volume=1; }
   }catch(e){}
 }
 function main(){ return document.querySelector('video.html5-main-video')||document.querySelector('video'); }
 // YouTube hay lưu trạng thái tắt tiếng / âm lượng 0 của lần trước: xóa để video mới không bắt đầu trong im lặng
 try{
   var k='yt-player-volume', raw=localStorage.getItem(k);
   if(raw){ var o=JSON.parse(raw), dd=JSON.parse(o.data); if(dd.muted||!dd.volume){ dd.muted=false; dd.volume=100; o.data=JSON.stringify(dd); localStorage.setItem(k,JSON.stringify(o)); } }
 }catch(e){}
 // Chi kiem tra trong 2 giay dau moi khi mot video bat dau (doi src = video moi; play lai cung video thi bo qua)
 var curSrc=null, timer=null, until=0;
 function stopWin(){ if(timer){ clearInterval(timer); timer=null; } }
 function startWin(v){
   stopWin(); until=Date.now()+2000; fix(v);
   timer=setInterval(function(){ if(Date.now()>=until){ stopWin(); return; } fix(v); },250);
 }
 function onStart(e){
   var v=e.target; if(!v||v.tagName!=='VIDEO') return;
   var src=v.currentSrc||v.src||'';
   if(e.type==='play' && src===curSrc) return;
   curSrc=src; startWin(v);
 }
 ['loadedmetadata','play'].forEach(function(n){ document.addEventListener(n,onStart,true); });
 var first=main(); if(first && !first.paused){ onStart({type:'play',target:first}); }
})();
