// Service Worker: App offline verfügbar halten (Supabase-Aufrufe gehen immer ins Netz)
const CACHE="igf-abn-v12";
const FILES=["./","index.html","buero.html","config.js","manifest.webmanifest","manifest-buero.webmanifest","icon-192.png","icon-512.png","igf-abnahme.ico","apple-touch-icon.png"];
self.addEventListener("install",e=>{ e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES))); self.skipWaiting(); });
self.addEventListener("activate",e=>{ e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k))))); self.clients.claim(); });
self.addEventListener("fetch",e=>{
  const u=new URL(e.request.url);
  if(e.request.method!=="GET"||u.origin!==location.origin) return;
  // erst Netz (damit Updates ankommen), sonst Cache
  e.respondWith(fetch(e.request).then(r=>{ const c=r.clone(); caches.open(CACHE).then(ca=>ca.put(e.request,c)); return r; }).catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||caches.match("index.html"))));
});
