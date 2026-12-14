const BUILD = 'v14';
/* install 不做任何网络预缓存：GH Pages 的 index.html 首字节动辄数秒，
   若放进 waitUntil 会把 SW 卡在 installing、二次访问缓存永远不生效。
   导航壳改由 fetch 拦截时在后台写入缓存，install 本身瞬时完成。 */
const CORE = [];
/* hb.js（手册正文 16KB）属"内容型"脚本：命中缓存直接用，不再每次回源。 */
const CONTENT_SCRIPTS = [];
self.addEventListener('install', e=>{
  e.waitUntil(caches.open(BUILD).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', e=>{
  e.waitUntil(caches.keys()
    .then(ks=>Promise.all(ks.filter(k=>k!==BUILD).map(k=>caches.delete(k))))
    .then(()=>self.clients.claim()));
});
self.addEventListener('fetch', e=>{
  const req=e.request;
  if(req.method!=='GET') return;
  const u=new URL(req.url);
  /* gcore CDN 题图：缓存优先。此前 SW 对跨域请求直接 return，
     每张图每次都要重新走网络（实测单图 0.7–2.4s，同源最坏 18s），
     二次访问和重复做题都慢。这里把 CDN 图片纳入 SW 缓存。 */
  if(u.hostname==='gcore.jsdelivr.net' && /\.(webp|png|jpe?g|gif)$/i.test(u.pathname)){
    e.respondWith(caches.match(req,{ignoreVary:true}).then(function(hit){
      if(hit) return hit;
      return fetch(req).then(function(r){
        /* 跨域 <img> 是 no-cors，response.type 为 opaque，同样可缓存 */
        if(r && (r.ok || r.type==='opaque')){
          var cp=r.clone(); caches.open(BUILD).then(function(c){ c.put(req,cp); });
        }
        return r;
      }).catch(function(){ return hit || fetch(req); });
    }));
    return;
  }
  if(u.origin!==location.origin) return;
  /* 导航请求：网络优先，成功则后台回填首页壳（install 不再预缓存），
     离线回退缓存首页 */
  if(req.mode==='navigate'){
    e.respondWith(fetch(req).then(function(r){
      if(r && r.ok){ var cp=r.clone(); caches.open(BUILD).then(function(c){ c.put('./',cp); c.put('index.html',cp.clone()); }); }
      return r;
    }).catch(function(){ return caches.match('index.html') || caches.match('./'); }));
    return;
  }
  /* 脚本/页面：网络优先，后台回填缓存。避免旧 app.js 被缓存后永不更新，
     导致「点相似题跳转报没找到」这类新旧版本不一致的问题。
     图片等静态资源仍走缓存优先，节省带宽。 */
  /* 内容型脚本（手册正文）：缓存优先，回源后回填 */
  const isContent = CONTENT_SCRIPTS.indexOf(u.pathname.split('/').pop()) >= 0;
  if(isContent){
    e.respondWith(caches.match(req).then(function(hit){
      if(hit) return hit;
      return fetch(req).then(function(r){
        if(r && r.ok){ var cp=r.clone(); caches.open(BUILD).then(function(c){ c.put(req,cp); }); }
        return r;
      });
    }).catch(function(){ return fetch(req); }));
    return;
  }
  const isCode = u.pathname.endsWith('.js') || u.pathname.endsWith('.html');
  if(isCode){
    e.respondWith(fetch(req).then(r=>{
      if(r.ok){ const cp=r.clone(); caches.open(BUILD).then(c=>c.put(req,cp)); }
      return r;
    }).catch(()=>caches.match(req).then(hit=>hit||caches.match('index.html'))));
    return;
  }
  e.respondWith(caches.match(req).then(hit=>{
    if(hit) return hit;
    return fetch(req).then(r=>{
      if(r.ok && (u.pathname.endsWith('.webp')
        ||u.pathname.endsWith('.jpg')||u.pathname.endsWith('.png'))){
        const cp=r.clone(); caches.open(BUILD).then(c=>c.put(req,cp));
      }
      return r;
    }).catch(()=>caches.match('index.html'));
  }));
});