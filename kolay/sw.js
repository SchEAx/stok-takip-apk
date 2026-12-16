// The app requires a live stock check. Never cache any stock, credentials or mutations.
self.addEventListener('install', e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate', e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e=>{
  if(e.request.mode!=='navigate')return;
  e.respondWith(fetch(e.request,{cache:'no-store'}).catch(()=>new Response(
    '<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Kolay Stok</title><body style="font:18px system-ui;color:#142749;background:#f4f6fa;padding:24px"><h2>Kolay Stok</h2><p>Stokları görmek için internet bağlantını kontrol et.</p><a href="./">Tekrar dene</a></body></html>',
    {headers:{'Content-Type':'text/html;charset=UTF-8','Cache-Control':'no-store'}})));
});
