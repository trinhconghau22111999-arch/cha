/* Lấy nguyên từ app TV Android (Scripts.kt): ẩn Shorts, ẩn thanh dưới + thanh lọc ở trang chủ, ẩn danh sách phát bên cạnh khi xem video. Nạp vào khung YouTube của Tivi.exe. */
(function(){
 if(window.__wbNoShorts) return; window.__wbNoShorts=true;
 var SHELF='ytm-reel-shelf-renderer,ytd-reel-shelf-renderer,ytm-reel-item-renderer,ytd-reel-item-renderer,ytm-shorts-lockup-view-model,ytm-shorts-lockup-view-model-v2,ytm-pivot-bar-item-renderer[aria-label*="Shorts"]';
 var CARD='ytm-compact-video-renderer,ytm-video-with-context-renderer,ytm-rich-item-renderer,ytm-media-item,ytm-rich-grid-media,ytd-rich-item-renderer,ytd-video-renderer,ytd-compact-video-renderer,ytd-grid-video-renderer,ytd-rich-grid-media';
 var st=document.createElement('style'); st.id='__wbNoShortsCss';
 st.textContent=SHELF+'{display:none!important}';
 (document.head||document.documentElement).appendChild(st);
 function hide(el){ if(el && el.style) el.style.setProperty('display','none','important'); }
 function sweep(){
   if(location.pathname.indexOf('/shorts')===0) return;
   try{
     var sh=document.querySelectorAll(SHELF);
     for(var i=0;i<sh.length;i++) hide(sh[i]);
     var as=document.querySelectorAll('a[href*="/shorts/"]');
     for(var j=0;j<as.length;j++){ hide(as[j].closest(CARD+','+SHELF) || as[j]); }
   }catch(e){}
 }
 var t=null;
 function later(){ if(t) return; t=setTimeout(function(){ t=null; sweep(); },300); }
 sweep();
 try{ new MutationObserver(later).observe(document.documentElement,{childList:true,subtree:true}); }catch(e){}
 })();
(function(){
 if(window.__wbHomeChrome) return; window.__wbHomeChrome=true;
 var st=document.createElement('style'); st.id='__wbHomeChromeCss';
 st.textContent=
   'html.wb-ytm-home ytm-pivot-bar-renderer,html.wb-ytm-home ytm-pivot-bar-item-renderer,'+
   'html.wb-ytm-home ytm-chip-cloud-renderer,html.wb-ytm-home .chip-cloud,html.wb-ytm-home ytm-related-chip-cloud-renderer,'+
   'html.wb-ytm-home ytd-feed-filter-chip-bar-renderer,html.wb-ytm-home #chips-wrapper{display:none!important}'+
   'html.wb-ytm-watch ytm-playlist-panel-renderer,html.wb-ytm-watch ytd-playlist-panel-renderer,'+
   'html.wb-ytm-watch ytm-playlist-panel-video-renderer,html.wb-ytm-watch ytd-playlist-panel-video-renderer{display:none!important}';
 (document.head||document.documentElement).appendChild(st);
 function sync(){
   try{
     var p=location.pathname, r=document.documentElement;
     if(!r) return;
     r.classList.toggle('wb-ytm-home', p==='/');
     r.classList.toggle('wb-ytm-watch', p==='/watch');
   }catch(e){}
 }
 var t=null;
 function later(){ if(t) return; t=setTimeout(function(){ t=null; sync(); },200); }
 sync();
 window.addEventListener('yt-navigate-finish', later, true);
 window.addEventListener('popstate', later, true);
 try{ new MutationObserver(later).observe(document.documentElement,{childList:true,subtree:true}); }catch(e){}
})();
