'use strict';
importScripts('./inbox.js');
const prefix='nestnote-'+new URL(self.registration.scope).pathname+'-';
const cacheName=prefix+'v2';
self.addEventListener('install',e=>e.waitUntil((async()=>{
  const cache=await caches.open(cacheName);
  await cache.addAll(['./','./index.html','./app.js','./inbox.js','./qrcode.js','./style.css','./mark.svg','./icon-180.png','./manifest.webmanifest']);
  await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
  const upgrading=(await caches.keys()).includes(prefix+'v1');
  for(const name of await caches.keys())if(name.startsWith(prefix)&&name!==cacheName)await caches.delete(name);
  await self.clients.claim();
  if(upgrading)setTimeout(async()=>{
    for(const w of await clients.matchAll({type:'window'}))if(w.url.startsWith(self.registration.scope))w.navigate(w.url).catch(()=>{});
  },600);
})()));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||!e.request.url.startsWith(self.registration.scope))return;
  e.respondWith((async()=>{
    const key=e.request.mode==='navigate'?'./':e.request;
    const c=await caches.open(cacheName);
    return await c.match(key)||fetch(e.request);
  })());
});
self.addEventListener('push',e=>{
  let data={};
  try{data=e.data.json()||{}}catch{}
  const m={id:String(data.id||crypto.randomUUID()),title:String(data.title||'栖信来信'),
           body:String(data.body||''),detail:String(data.detail||''),sent:Number(data.sent)||Date.now()/1000};
  e.waitUntil(Promise.all([
    self.registration.showNotification(m.title,{body:m.body,data:m,tag:m.id,icon:'./icon-180.png'}).then(async()=>{
      if(!/^probe-[0-9a-f]{48}$/.test(data.receiptTopic||''))return;
      // One anonymous receipt for a diagnostic push only. No device or message content.
      try{await fetch('https://ntfy.sh/'+data.receiptTopic,{method:'POST',body:'shown',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.timeout(7000)})}catch{}
    }),
    (async()=>{
      try{await inbox(m)}catch{}
      for(const w of await clients.matchAll({type:'window'}))w.postMessage({update:true});
    })()
  ]));
});
self.addEventListener('notificationclick',e=>{
  const m=e.notification.data;
  e.notification.close();
  e.waitUntil((async()=>{
    try{await inbox(m)}catch{}
    const url=self.registration.scope+'#mail='+encodeURIComponent(m.id);
    for(const w of await clients.matchAll({type:'window',includeUncontrolled:true})){
      if(w.url.startsWith(self.registration.scope)){w.postMessage({id:m.id});await w.focus();return;}
    }
    await clients.openWindow(url);
  })());
});
