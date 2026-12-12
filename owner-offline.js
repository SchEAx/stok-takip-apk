/* SchEAx-only encrypted device copy. Pending changes are never auto-uploaded. */
(function(){
 'use strict';
 const h=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const canonical=x=>x===undefined?'null':x===null||typeof x!=='object'?JSON.stringify(x):Array.isArray(x)?'['+x.map(canonical).join(',')+']':'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';
 const hash=async value=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonical(value))))].map(x=>x.toString(16).padStart(2,'0')).join('');
 const requestPromise=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
 const actionName={stock_in:'Giriş',stock_out:'Çıkış',reserve:'Rezerve',create:'Yeni ürün',edit:'Düzenleme',delete:'Silme'};
 function create({kind,session,apiBase,allowEdit=true}){
  const prefix=kind==='ekran'?'/offline':'/api/offline',dbName='gi-owner-copy-'+kind+'-v1';
  let database,ownerKey='',snapshot=null,pending=[],authorized=false,generation=0,loading=false,applying=false,plan=null,view='products',filter='',recordTable='',limit=80,editor=null,lastSeq=0;
  let overlay,button,statusText='',downloadTimer,restoring=null,keyPromise=null,plannedOperations=[],authorizedBinding='',saving=false;
  const isOwner=p=>String(p?.username||p?.name||'').trim().toLocaleLowerCase('tr-TR')==='scheax'&&(kind==='ekran'?p.is_admin===true:p.role==='admin');
  const total=p=>kind==='ekran'&&p?.product_type==='cerceve'?Number(p.socket_quantity||0)+Number(p.no_socket_quantity||0):Number(p?.quantity||0);
  const title=p=>p.product_name||[p.product_brand,p.category,p.vehicle_brand,p.vehicle_model].filter(Boolean).join(' ')||'Ürün';
  const location=p=>kind==='ekran'?[p.box_no?'Koli '+p.box_no:'',p.shelf_location?'Raf '+p.shelf_location:''].filter(Boolean).join(' / '):p.location||'Konum yok';
  const tableLabels={stock_products:'Ürünler ve konumlar',stock_movements:'Stok hareketleri',stock_requests:'Talepler',stock_reservations:'Talep rezerveleri',garage_manual_reservations:'Satış rezerveleri',purchase_orders:'Verilen siparişler',purchase_order_items:'Sipariş kalemleri',purchase_order_draft_items:'Sipariş taslağı',app_activity_logs:'İşlem geçmişi',customer_surveys:'Anketler',app_users:'Kullanıcılar',depo_items:'Ürünler ve koliler',depo_payments:'Ödemeler',depo_stock_movements:'Stok hareketleri',depo_movements:'Stok hareketleri',depo_personnel:'Personeller'};
  function photo(p){
   let value=p.image_thumb_url||p.image_url||'';if(!value)return '';
   const marker='/storage/v1/object/public/depo-resimler/';
   if(kind==='ekran'&&value.includes(marker))value=apiBase.replace(/\/api\/?$/,'/media')+'/depo-resimler/'+value.split(marker)[1].replace(/^\/+/, '');
   if(kind==='garageflow'&&value.startsWith('/uploads/'))value=apiBase+value;
   try{const url=new URL(value,apiBase+'/');return /^https?:$/.test(url.protocol)?url.href:'';}catch{return '';}
  }
  function recordHTML(row){return '<dl>'+Object.entries(row).filter(([k])=>!k.startsWith('_')).map(([k,v])=>'<dt>'+h(labels[k]||({created_at:'Tarih',updated_at:'Güncelleme',quantity:'Adet',reserved_quantity:'Rezerve',name:'Ad',username:'Kullanıcı',role:'Rol',is_active:'Aktif',description:'Açıklama',status:'Durum',amount:'Tutar',customer_name:'Müşteri',plate:'Plaka',movement_type:'Hareket',remaining_quantity:'Kalan adet',id:'Kayıt kimliği'}[k])||k.replaceAll('_',' '))+'</dt><dd>'+h(typeof v==='object'?JSON.stringify(v):v)+'</dd>').join('')+'</dl>';}
  async function db(){if(database)return database;const req=indexedDB.open(dbName,1);req.onupgradeneeded=()=>{for(const name of ['meta','snapshot','outbox'])req.result.createObjectStore(name);};database=await requestPromise(req);return database;}
  async function get(store,key){const database=await db();return requestPromise(database.transaction(store).objectStore(store).get(key));}
  async function write(store,key,value){const database=await db();await new Promise((resolve,reject)=>{const tx=database.transaction(store,'readwrite');if(value===undefined)tx.objectStore(store).delete(key);else tx.objectStore(store).put(value,key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});}
  async function key(){if(keyPromise)return keyPromise;keyPromise=(async()=>{const existing=await get('meta','encryption-key');if(existing)return existing;const candidate=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']),database=await db();return new Promise((resolve,reject)=>{const tx=database.transaction('meta','readwrite'),store=tx.objectStore('meta'),request=store.get('encryption-key');let chosen;request.onsuccess=()=>{chosen=request.result||candidate;if(!request.result)store.put(candidate,'encryption-key');};tx.oncomplete=()=>resolve(chosen);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});})();try{return await keyPromise;}catch(error){keyPromise=null;throw error;}}
  async function encrypt(value){const iv=crypto.getRandomValues(new Uint8Array(12)),data=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(),new TextEncoder().encode(JSON.stringify(value)));return {iv,data};}
  async function decrypt(value){if(!value)return null;return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:value.iv},await key(),value.data)));}
  async function binding(){return session.binding();}
  async function load(){snapshot=await decrypt(await get('snapshot',ownerKey));const database=await db(),rows=await requestPromise(database.transaction('outbox').objectStore('outbox').getAll());pending=[];for(const row of rows){if(row.owner===ownerKey)pending.push(await decrypt(row.value));}pending.sort((a,b)=>a.sequence-b.sequence||a.id.localeCompare(b.id));}
  function working(){const map=new Map((snapshot?.products||[]).filter(p=>!p.location_archived_at).map(p=>[String(p.id),structuredClone(p)]));for(const op of pending){const old=map.get(op.product_id);if(op.action==='create'){map.set(op.product_id,{id:op.product_id,...op.fields,quantity:Number(op.fields.initial_quantity||0),reserved_quantity:0,socket_quantity:Number(op.fields.initial_socket_quantity||0),no_socket_quantity:Number(op.fields.initial_no_socket_quantity||0),_local:true});continue;}if(!old)continue;if(op.action==='delete'){map.delete(op.product_id);continue;}if(op.action==='edit'){Object.assign(old,op.fields);continue;}const n=Number(op.amount);if(op.action==='reserve')old.reserved_quantity=Number(old.reserved_quantity||0)+n;else{const field=kind==='ekran'&&old.product_type==='cerceve'?op.variant:'quantity';old[field]=Number(old[field]||0)+(op.action==='stock_in'?n:-n);}}return [...map.values()];}
  async function saveOperations(ops){
   if(!authorized||!ownerKey||!snapshot)throw Error('Önce bu cihazda SchEAx hesabıyla çevrimiçi veri kopyası oluştur');
   const rows=[];for(const op of ops){op.sequence=Math.max(lastSeq+1,Date.now());lastSeq=op.sequence;const original=snapshot.products.find(p=>String(p.id)===op.product_id);op.base_hash=original?original._offline_hash||await hash(original):await hash(null);rows.push({key:ownerKey+':'+op.id,value:{owner:ownerKey,value:await encrypt(op)}});}
   const database=await db();await new Promise((resolve,reject)=>{const tx=database.transaction('outbox','readwrite');for(const row of rows)tx.objectStore('outbox').put(row.value,row.key);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
   plan=null;await load();render();
  }
  function ensureUI(){
   if(overlay)return;
   button=document.createElement('button');button.type='button';button.className='owner-copy-launch';button.textContent='📱 Cihaz Kopyası';button.hidden=true;button.onclick=()=>open();document.body.appendChild(button);
   overlay=document.createElement('section');overlay.className='owner-copy-overlay';overlay.hidden=true;overlay.setAttribute('role','dialog');overlay.setAttribute('aria-modal','true');overlay.setAttribute('aria-label','SchEAx cihaz kopyası');document.body.appendChild(overlay);
   overlay.addEventListener('click',event=>{const target=event.target.closest('[data-owner-action]');if(target)handle(target.dataset.ownerAction,target.dataset.id).catch(showError);});
   overlay.addEventListener('input',event=>{if(event.target.id==='owner-copy-search'){filter=event.target.value;const start=event.target.selectionStart,end=event.target.selectionEnd;limit=80;renderContent();const next=overlay.querySelector('#owner-copy-search');next?.focus({preventScroll:true});try{next?.setSelectionRange(start,end);}catch{}}if(event.target.id==='owner-approve'){const apply=overlay.querySelector('[data-owner-action="apply"]');if(apply)apply.disabled=!event.target.checked||applying;}});
   overlay.addEventListener('change',event=>{if(event.target.id==='owner-record-table'){recordTable=event.target.value;limit=80;renderContent();}});
   overlay.addEventListener('submit',event=>{event.preventDefault();if(event.target.id==='owner-editor-form')saveEditor(event.target).catch(showError);});
  }
  function showError(error){statusText=error?.message||String(error);plan=null;if(editor&&overlay&&!overlay.hidden){const node=overlay.querySelector('.owner-copy-state');if(node)node.textContent=statusText;return;}render();}
  function render(){
   ensureUI();button.hidden=!authorized;button.title=statusText;button.textContent=loading&&!snapshot?'📱 Kopya hazırlanıyor…':'📱 Cihaz Kopyası'+(pending.length?' · '+pending.length:'');
   if(overlay.hidden)return;
   const when=snapshot?.created_at?new Date(snapshot.created_at).toLocaleString('tr-TR'):'Henüz indirilmedi';
   overlay.innerHTML=`<div class="owner-copy-shell"><header><div><strong>${kind==='ekran'?'Ekran & Çerçeve':'GarageFlow'} · Cihaz Kopyası</strong><small>SchEAx · Son sunucu kopyası: ${h(when)}</small></div><button type="button" data-owner-action="close" ${applying?'disabled':''}>Kapat</button></header><p class="owner-copy-state" role="status">${h(statusText||'Bu cihazdaki işlemler onayına kadar sunucuya gönderilmez.')}</p><nav><button data-owner-action="products">Ürünler</button><button data-owner-action="records">Tüm kayıtlar</button><button data-owner-action="pending">Bekleyenler (${pending.length})</button><button data-owner-action="download" ${loading||applying?'disabled':''}>${loading?'İndiriliyor…':'Kopyayı güncelle'}</button></nav><div id="owner-copy-content"></div></div>`;
   renderContent();
  }
  function renderContent(){
   if(!overlay||overlay.hidden)return;const content=overlay.querySelector('#owner-copy-content');if(!content)return;
   if(editor){content.innerHTML=editorHTML();return;}
   if(view==='pending'){
    content.innerHTML=`<h2>Bekleyen işlemler</h2><p>Bağlantı geldiğinde önce karşılaştır. Sunucuya yazmak için ayrıca onay vermen gerekir.</p>${pending.map(op=>`<div class="owner-pending"><div><strong>${h(actionName[op.action])} · ${h(title(working().find(p=>p.id===op.product_id)||snapshot?.products.find(p=>p.id===op.product_id)||op.fields||{}))}</strong><small>${h(op.amount||'')} ${h(op.variant==='socket_quantity'?'Soketli':op.variant==='no_socket_quantity'?'Soketsiz':'')} · ${h(op.note||'')}</small></div><button data-owner-action="remove" data-id="${h(op.id)}" ${applying?'disabled':''}>Vazgeç</button></div>`).join('')||'<p>Bekleyen işlem yok.</p>'}<button class="owner-primary" data-owner-action="preview" ${!pending.length||applying?'disabled':''}>Sunucuyla karşılaştır</button>${plan?`<div class="owner-plan"><h3>Onay öncesi değişiklikler</h3>${plan.changes.map(change=>`<div class="owner-pending"><div><strong>${h(change.product_name||change.action)} · ${h(actionName[change.action])}</strong><small>${change.already_applied?'Sunucuda daha önce kaydedilmiş; tekrar uygulanmayacak':`${h(change.location)} · Stok: ${h(change.before)} → ${h(change.after)} · Rezerve: ${h(change.reserved_before)} → ${h(change.reserved_after)}${change.server_changed?' · SUNUCUDA KOPYADAN SONRA DEĞİŞMİŞ':''}`}</small>${change.changes?`<div>${Object.entries(change.changes).map(([key,value])=>`<p>${h(labels[key]||key)}: ${h(value.before)} → ${h(value.after)}</p>`).join("")}</div>`:''}</div></div>`).join('')}<label><input type="checkbox" id="owner-approve"> Değişiklikleri gördüm, sunucuya gönderilmesini onaylıyorum.</label><button class="owner-primary" data-owner-action="apply" disabled>${applying?'Gönderiliyor…':'Onayla ve sunucuya gönder'}</button></div>`:''}`;return;
   }
   if(view==='records'){
    const tables=Object.keys(snapshot?.records||{});if(!tables.includes(recordTable))recordTable=tables[0]||'';
    const query=filter.toLocaleLowerCase('tr-TR'),rows=(snapshot?.records?.[recordTable]||[]).filter(row=>!query||JSON.stringify(row).toLocaleLowerCase('tr-TR').includes(query));
    content.innerHTML=`<h2>Kayıt arşivi</h2><form role="search" autocomplete="off"><input id="owner-copy-search" type="search" name="archive-query" autocomplete="off" placeholder="Kayıtlarda ara" value="${h(filter)}"></form><select id="owner-record-table">${tables.map(name=>`<option value="${h(name)}" ${name===recordTable?'selected':''}>${h(tableLabels[name]||name)}</option>`).join('')}</select><p>${rows.length} kayıt</p>${rows.slice(0,limit).map(row=>`<details class="owner-record"><summary>${h(row.product_name||row.name||row.description||row.id||'Kayıt')}</summary>${recordHTML(row)}</details>`).join('')}${rows.length>limit?'<button data-owner-action="more">Devamını göster</button>':''}`;return;
   }
   const query=filter.trim().toLocaleLowerCase('tr-TR'),rows=working().filter(p=>!query||query.split(/\s+/).every(term=>JSON.stringify(p).toLocaleLowerCase('tr-TR').includes(term)));
   content.innerHTML=`<div class="owner-products-head"><form role="search" autocomplete="off"><input id="owner-copy-search" type="search" name="inventory-offline-query" autocomplete="off" placeholder="Ürün, marka, model, koli veya raf ara" value="${h(filter)}"></form><button data-owner-action="new">+ Ürün</button></div><p>${rows.length} ürün · ${pending.length} bekleyen işlem</p><div class="owner-products">${rows.slice(0,limit).map(p=>`<article>${photo(p)?`<img class="owner-photo" src="${h(photo(p))}" alt="" loading="lazy">`:""}<strong>${h(title(p))}</strong><small>${h([p.vehicle_brand,p.vehicle_model,p.vehicle_year,p.media_brand].filter(Boolean).join(' '))}</small><p>${h(location(p))}</p><div class="owner-stock"><span>Toplam stok</span><b>${total(p)}</b></div>${kind==='garageflow'?`<small>Rezerve: ${Number(p.reserved_quantity||0)} · Kullanılabilir: ${total(p)-Number(p.reserved_quantity||0)}</small>`:`${p.product_type==='cerceve'?`<small>Soketli: ${Number(p.socket_quantity||0)} · Soketsiz: ${Number(p.no_socket_quantity||0)}</small>`:''}`}<div class="owner-actions"><button class="owner-in" data-owner-action="stock_in" data-id="${h(p.id)}">Giriş</button><button class="owner-out" data-owner-action="${kind==='garageflow'?'reserve':'stock_out'}" data-id="${h(p.id)}">${kind==='garageflow'?'Rezerve':'Çıkış'}</button></div>${allowEdit?`<div class="owner-actions"><button data-owner-action="edit" data-id="${h(p.id)}">Düzenle</button><button data-owner-action="delete" data-id="${h(p.id)}">Sil</button></div>`:''}</article>`).join('')}</div>${rows.length>limit?'<button data-owner-action="more">Devamını göster</button>':''}`;
  }
  const fields=()=>kind==='ekran'?['product_type','product_name','box_no','shelf_location','barcode','vehicle_brand','vehicle_model','vehicle_year','screen_inch','media_brand','ram','storage','note']:['product_brand','category','sub_category','vehicle_brand','vehicle_model','vehicle_type','vehicle_year','variant','location','barcode','min_stock','purchase_price','purchase_currency','average_sale_price','note'];
  const labels={product_type:'Ürün tipi (cerceve / multimedya)',product_name:'Ürün adı',box_no:'Koli',shelf_location:'Raf',barcode:'Barkod',vehicle_brand:'Araç markası',vehicle_model:'Araç modeli',vehicle_type:'Araç tipi',vehicle_year:'Yıl',screen_inch:'İnç',media_brand:'Multimedya markası',ram:'RAM',storage:'Hafıza',note:'Not',product_brand:'Ürün markası',category:'Kategori',sub_category:'Alt kategori',variant:'Varyant',location:'Raf / konum',min_stock:'Kritik stok',purchase_price:'Maliyet',purchase_currency:'Maliyet para birimi (TRY / USD)',average_sale_price:'Satış fiyatı'};
  function editorHTML(){
   const p=editor.product||{},stock=['stock_in','stock_out','reserve'].includes(editor.action);
   const fieldHTML=k=>{
    if(k==='product_type')return `<label>Ürün tipi<select name="product_type" ${editor.action!=='new'?'disabled':''}><option value="cerceve" ${p[k]!=='multimedya'?'selected':''}>Çerçeve</option><option value="multimedya" ${p[k]==='multimedya'?'selected':''}>Multimedya</option></select></label>`;
    if(k==='purchase_currency')return `<label>Maliyet para birimi<select name="purchase_currency"><option value="TRY" ${p[k]!=='USD'?'selected':''}>TL</option><option value="USD" ${p[k]==='USD'?'selected':''}>USD</option></select></label>`;
    return `<label>${h(labels[k])}<input name="${k}" value="${h(p[k]??'')}" autocomplete="off" ${['min_stock','purchase_price','average_sale_price'].includes(k)?'type="number" min="0" step="0.01"':''}></label>`;
   };
   return `<form id="owner-editor-form" autocomplete="off"><h2>${h(editor.action==='new'?'Yeni ürün':actionName[editor.action])}</h2>${stock?`<p>${h(title(p))} · ${h(location(p))}</p><label>Adet<input name="amount" type="number" min="1" max="1000000000" inputmode="numeric" value="1"></label>${kind==='ekran'&&p.product_type==='cerceve'?'<label>Stok türü<select name="variant"><option value="socket_quantity">Soketli</option><option value="no_socket_quantity">Soketsiz</option></select></label>':''}<label>Not<input name="note" autocomplete="off"></label>`:editor.action==='delete'?`<p>${h(title(p))} kaydı silme için bekleyen listeye alınacak. Sunucuda uygulanmadan önce tekrar onaylayacaksın.</p><p>Stoğu ve rezervesi sıfır olmalı. Geçmişe bağlı kayıtlar korunur.</p>`:fields().map(fieldHTML).join('')}<div class="owner-actions"><button class="owner-primary" type="submit">Bu cihazda beklet</button><button type="button" data-owner-action="cancel-editor">Vazgeç</button></div></form>`;
  }
  async function saveEditor(form){
   if(applying||saving)return;saving=true;const submit=form.querySelector('[type="submit"]');if(submit)submit.disabled=true;
   try{
   const values=new FormData(form),e=editor;let op={id:crypto.randomUUID(),product_id:e.product?.id||crypto.randomUUID(),action:e.action==='new'?'create':e.action,note:''};
   if(['stock_in','stock_out','reserve'].includes(e.action)){
    op.amount=Number(values.get('amount'));if(!Number.isSafeInteger(op.amount)||op.amount<1)throw Error('Adet pozitif tam sayı olmalı');op.variant=values.get('variant')||'quantity';op.note=String(values.get('note')||'');const p=e.product;
    const available=e.action==='reserve'?total(p)-Number(p.reserved_quantity||0):kind==='ekran'&&p.product_type==='cerceve'?Number(p[op.variant]||0):total(p);
    if(e.action!=='stock_in'&&op.amount>available)throw Error('Cihaz kopyasında yeterli kullanılabilir stok yok');
   }else if(e.action!=='delete'){
    op.fields={};for(const k of fields()){if(kind==='ekran'&&k==='product_type'&&e.action!=='new')continue;const value=String(values.get(k)||'').trim();if(e.action==='new'||String(e.product[k]??'')!==value)op.fields[k]=value||null;}
    if(kind==='garageflow'){for(const k of ['min_stock','purchase_price','average_sale_price'])if(Object.hasOwn(op.fields,k))op.fields[k]=Number(op.fields[k]||0);}
    if(e.action==='new')for(const k of kind==='ekran'?['product_type','product_name','box_no']:['category','vehicle_brand','vehicle_model'])if(!op.fields[k])throw Error('Zorunlu alan: '+labels[k]);
   }else if(total(e.product)||Number(e.product.reserved_quantity||0))throw Error('Stoklu / rezerveli ürünü silme kuyruğuna alamazsın');
   await saveOperations([op]);editor=null;statusText='İşlem yalnızca bu cihazda bekliyor. Sunucuya gönderilmedi.';render();
   }finally{saving=false;if(submit)submit.disabled=false;}
  }
  async function open(){if(!authorized&&!await restore())return;ensureUI();if(!overlay.hidden)return;overlay.hidden=false;document.body.classList.add('owner-copy-open');await load();render();}
  function close(){if(applying)return;overlay.hidden=true;editor=null;document.body.classList.remove('owner-copy-open');}
  async function handle(action,id){
   if(action==='close')return close();if(action==='cancel-editor'){editor=null;render();return;}
   if(applying)return;
   if(['products','records','pending'].includes(action)){view=action;filter='';editor=null;plan=null;render();return;}
   if(action==='more'){limit+=80;renderContent();return;}
   if(action==='download')return download();
   if(action==='remove'){
    const op=pending.find(x=>x.id===id),remove=op?.action==='create'?pending.filter(x=>x.product_id===op.product_id):[op].filter(Boolean);
    if(remove.length>1&&!window.confirm('Bu yeni ürünü ve ona ait '+(remove.length-1)+' bekleyen işlemi iptal etmek istiyor musun?'))return;
    const database=await db();await new Promise((resolve,reject)=>{const tx=database.transaction('outbox','readwrite');for(const item of remove)tx.objectStore('outbox').delete(ownerKey+':'+item.id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});plan=null;plannedOperations=[];await load();render();return;
   }
   if(action==='preview'){
    await load();if(!pending.length)return;statusText='Sunucudaki güncel kayıtlarla karşılaştırılıyor…';render();
    plannedOperations=pending.slice(0,100).map(({sequence,...op})=>op);plan=await session.api(prefix+'/preview',{body:{operations:plannedOperations,device_id:session.id()}});statusText=pending.length>100?'İlk 100 işlem aşağıda. Kalanlar sonraki onayına kadar cihazda bekleyecek.':'Aşağıdaki değişiklikleri inceleyip onaylayabilirsin.';render();return;
   }
   if(action==='apply'){
    if(!plan||!overlay.querySelector('#owner-approve')?.checked)return;if(loading)throw Error('Cihaz kopyasının indirilmesi tamamlanınca tekrar onaylayabilirsin.');
    const operations=plannedOperations,approvedPlan=plan,applyOwner=ownerKey,applyGeneration=generation;applying=true;statusText='Onayladığın değişiklikler gönderiliyor…';render();
    try{
     await load();for(const op of operations){const current=pending.find(x=>x.id===op.id);if(!current||canonical((({sequence,...rest})=>rest)(current))!==canonical(op))throw Error('Bekleyen liste başka bir sekmede değişmiş. Yeniden karşılaştır.');}
     const response=await session.api(prefix+'/apply',{body:{operations,plan_token:approvedPlan.plan_token,approved:true,device_id:session.id()}});if(response.committed!==true||!Array.isArray(response.applied))throw Error('Sunucu sonucu doğrulanamadı; bekleyen işlemler korundu');
     if(!authorized||ownerKey!==applyOwner||generation!==applyGeneration)throw Error('Hesap yenilenmiş; işlem sonucu sonraki karşılaştırmada doğrulanacak.');
     const products=new Map(snapshot.products.map(p=>[String(p.id),p]));for(const result of response.applied){if(result.product)products.set(String(result.product_id),result.product);else if(result.action==='delete')products.delete(String(result.product_id));}
     snapshot.products=[...products.values()];const payload=await encrypt(snapshot),database=await db();await new Promise((resolve,reject)=>{const tx=database.transaction(['snapshot','outbox'],'readwrite');tx.objectStore('snapshot').put(payload,ownerKey);for(const result of response.applied)tx.objectStore('outbox').delete(ownerKey+':'+result.id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
     plan=null;plannedOperations=[];await load();statusText='Onaylanan işlemler sunucuya kaydedildi.';
    }finally{applying=false;render();}
    download().catch(showError);
    window.dispatchEvent(new CustomEvent('owner-offline-synced',{detail:{kind}}));
    return;
   }
   if(action==='new'){editor={action:'new'};renderContent();return;}
   if(['stock_in','stock_out','reserve','edit','delete'].includes(action)){if(['edit','delete'].includes(action)&&!allowEdit)return;const product=working().find(p=>String(p.id)===String(id));if(product){editor={action,product};renderContent();}}
  }
  async function download(){
   if(loading||applying||editor||!authorized)return;const epoch=generation;loading=true;statusText='Tüm kayıtlar bu cihaza indiriliyor…';render();
   try{const result=await session.api(prefix+'/snapshot',{method:'GET'});if(epoch!==generation||!authorized)return;if(String(result.owner?.key)!==ownerKey||result.schema!==1)throw Error('Kopya hesabı doğrulanamadı');const encrypted=await encrypt(result);if(epoch!==generation||!authorized)return;await write('snapshot',ownerKey,encrypted);if(epoch!==generation||!authorized)return;snapshot=result;statusText=`${result.products.length} ürün ve kayıt arşivi cihazda hazır. Bekleyenler otomatik gönderilmez.`;downloadImages(result,epoch).catch(error=>console.warn('Fotoğraf kopyası:',error.name||error.message));}
   finally{loading=false;render();}
  }
  async function onAuthenticated(profile){
   generation++;if(!isOwner(profile)){await lock();return;}
   if(!session.has())return;ownerKey=kind==='ekran'?String(profile.name).trim().toLocaleLowerCase('tr-TR'):String(profile.id||profile.key);authorizedBinding=await binding();authorized=true;await write('meta','unlocked',{owner:ownerKey,device:session.id(),binding:authorizedBinding});await load();ensureUI();if(!editor&&!saving&&!applying)render();
   if(!snapshot||Date.now()-Date.parse(snapshot.created_at)>5*60*1000)download().catch(showError);
  }
  async function downloadImages(result,epoch){
   if(typeof caches==='undefined')return;const cache=await caches.open(kind+'-owner-images-v1'),urls=[...new Set(result.products.map(photo).filter(url=>/^https?:/.test(url)))];let next=0;
   async function worker(){while(next<urls.length&&epoch===generation&&authorized){const url=urls[next++],request=new Request(url,{mode:'no-cors',credentials:'omit',referrerPolicy:'no-referrer'});if(await cache.match(request))continue;try{const response=await fetch(request);if(response.ok||response.type==='opaque')await cache.put(request,response);}catch(error){if(error.name==='QuotaExceededError')return;}}}
   await Promise.all([worker(),worker(),worker()]);
  }
  async function restore(){
   if(authorized&&snapshot&&session.has()&&authorizedBinding===await binding())return true;
   if(restoring)return restoring;restoring=(async()=>{if(!session.has())return false;const unlocked=await get('meta','unlocked');if(!unlocked||unlocked.device!==session.id()||unlocked.binding!==await binding())return false;ownerKey=unlocked.owner;authorizedBinding=unlocked.binding;await load();authorized=!!snapshot;if(authorized){ensureUI();render();}return authorized;})();try{return await restoring;}finally{restoring=null;}
  }
  async function lock(){generation++;authorized=false;authorizedBinding='';ownerKey='';snapshot=null;pending=[];plan=null;plannedOperations=[];editor=null;view='products';filter='';limit=80;statusText='';if(overlay)overlay.hidden=true;if(button)button.hidden=true;document.body.classList.remove('owner-copy-open');await write('meta','unlocked',undefined);}
  function afterMutation(){clearTimeout(downloadTimer);if(authorized)downloadTimer=setTimeout(()=>download().catch(showError),5000);}
  window.addEventListener('online',()=>{if(authorized){statusText=pending.length?'Bağlantı geldi. Bekleyen işlemler için önce karşılaştırıp onay vermen gerekiyor.':'Bağlantı geldi. Cihaz kopyasını güncelleyebilirsin.';render();}});
  window.addEventListener('offline',()=>{open().catch(showError);});
  window.addEventListener('storage',event=>{if(event.key==='gi_'+kind+'_remember_v1'&&authorized)binding().then(value=>{if(value!==authorizedBinding)return lock();}).catch(showError);});
  setInterval(()=>{if(authorized&&document.visibilityState!=='hidden'&&navigator.onLine!==false)download().catch(showError);},5*60*1000);
  return {onAuthenticated,restore,lock,open,openIfAvailable:async()=>{if(await restore()){await open();return true;}return false;},afterMutation,download};
 }
 window.createOwnerOfflineCopy=create;
})();
