// Nur die App-Dateien offline halten; Kataster-Abrufe gehen immer ins Netz.
const PRE="igf-flst-", CACHE=PRE+"1.0.0";
const FILES=["./","index.html","app.js","leaflet.js","leaflet.css","manifest.webmanifest","icon-192.png","icon-512.png"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)));self.skipWaiting()});
// nur eigene alte Caches löschen – die Abnahme-App liegt auf derselben Adresse
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith(PRE)&&n!==CACHE).map(n=>caches.delete(n)))));self.clients.claim()});
self.addEventListener("fetch",e=>{
  if(e.request.method!=="GET"||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(fetch(e.request,{cache:"no-cache"}).then(r=>{if(r.ok){const c=r.clone();caches.open(CACHE).then(a=>a.put(e.request,c))}return r})
    .catch(async()=>{const c=await caches.open(CACHE);return await c.match(e.request,{ignoreSearch:true})||c.match("index.html")}));
});
