(() => {
'use strict';
const BASE='https://api.scheax.com.tr/migration-test';
const el=id=>document.getElementById(id);
const icon=id=>`<svg aria-hidden="true"><use href="#${id}"/></svg>`;
const h=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fold=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/ı/g,'i').trim().replace(/\s+/g,' ');
const key=s=>String(s||'').normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('tr-TR');
const text=(...parts)=>parts.filter(Boolean).join(' ');
const available=p=>Math.max(0,Number(p.quantity)-Number(p.reserved_quantity||0));
const label=p=>text(p.product_brand,p.category)||p.product_name||'Ürün';
const car=p=>text(p.vehicle_brand,p.vehicle_model);
const variant=p=>[p.vehicle_type,p.vehicle_year].filter(Boolean).join(' · ');
const locationName=p=>p.location||'Raf belirtilmedi';
const date=s=>new Date(s).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
let token='', profile=null, rights={}, groups=[], reservations=[], view='products', category='', limit=24;
let loading=false, busy=false, generation=0, action=null, toastTimer, lastLoad=0;
const session=createRememberDeviceSession({kind:'kolay',apiBase:BASE,getAccess:()=>token,setAccess:t=>{token=t;}});
function status(message='',error=false,retry=false){
  el('status').hidden=!message;
  el('status').classList.toggle('error',error);
  el('message').textContent=message;
  el('retry').hidden=!retry;
}
function toast(message) {
  clearTimeout(toastTimer); el('toast').textContent=message;el('toast').hidden=false;
  toastTimer=setTimeout(()=>el('toast').hidden=true,3400);
}
async function api(path,body) {
  const data=await session.api('/api/kolay/'+path,body?{body}:{method:'GET'});
  if(data.status!=='ok') throw Error('Yanıt alınamadı. Tekrar dene.');
  return data;
}
function photoURL(raw) {
  const value=String(raw||'').trim();
  if(!value)return '';
  try {
    const url=new URL(value.replace(/^\/uploads\//,'uploads/'),BASE+'/');
    if(url.origin===new URL(BASE).origin && url.pathname.startsWith('/migration-test/uploads/'))return url.href;
    if(url.origin===new URL(BASE).origin && url.pathname.startsWith('/uploads/'))return BASE+url.pathname;
  } catch {}
  return '';
}
function groupProducts(rows){
  const grouped=new Map();
  for(const p of rows) {
    const fields=[p.product_brand,p.category,p.vehicle_brand,p.vehicle_model,p.vehicle_type,p.vehicle_year];
    const k=JSON.stringify(fields.some(Boolean)?fields.map((s,i)=>i===1?key(s):fold(s)):[p.barcode||p.id]);
    if(!grouped.has(k))grouped.set(k,{first:p,members:[],stock:0,reserved:0,min:0,search:fields.slice(0,5).map(fold),photo:'',thumb:''});
    const g=grouped.get(k);
    g.members.push(p);
    g.stock+=Number(p.quantity);g.reserved+=Number(p.reserved_quantity||0);g.min+=Number(p.min_stock||0);
    g.photo ||= photoURL(p.image_url);
    g.thumb ||= photoURL(p.image_thumb_url);
    if(!car(p)&&!p.product_brand)g.search.push(fold(p.product_name).replace(/\b(?:19|20)\d{2}\b/g,''));
    if(p.barcode)g.search.push(fold(p.barcode));
  }
  return [...grouped.values()];
}

function picture(src,large) {
  if(!src) return `<div class="picture">${icon('box')}</div>`;
  return `<button class="picture" data-enlarge="${h(large||src)}" aria-label="Fotoğrafı büyüt">
    <img src="${h(src)}" loading="lazy" alt=""><svg class="expand" aria-hidden="true"><use href="#zoom"/></svg></button>`;
}
function rack(text) {
  return `<div class="rline">${icon('pin')}<span>${h(text)}</span></div>`;
}
function productCard(g,i) {
  const p=g.first, qty=Math.max(0,g.stock-g.reserved), places=[...new Set(g.members.map(locationName))].join(', ');
  const stockClass=qty===0?'none':qty<=g.min?'low':'';
  return `<article>
    <div class="info">${picture(g.thumb||g.photo,g.photo)}
      <div><h3>${h(label(p))}</h3>
      <div class="vehicle">${h(car(p))}</div>
      ${variant(p)?`<div class="variant">${h(variant(p))}</div>`:''}</div>
    </div>
    <div class="where">${rack(places)}
      <span class="stock ${stockClass}">${qty===0?'Stok yok':'Kullanılabilir'} <b>${qty}</b></span>
    </div>
    <div class="actions">
      ${rights.entry?`<button class="entry" data-op="entry" data-row="${i}">${icon('plus')}Giriş</button>`:''}
      ${rights.reserve?`<button class="reserve" data-op="reserve" data-row="${i}" ${qty<=0?'disabled':''}>${icon('mark')}Rezerve</button>`:''}
    </div></article>`;
}
function reservedCard(p,i) {
  const photo=photoURL(p.image_url),thumb=photoURL(p.image_thumb_url);
  return `<article>
    <div class="info">${picture(thumb||photo,photo)}
    <div><h3>${h(p.product_name||p.category)}</h3>
    <div class="byline">${h(p.created_by)+' · '}${h(date(p.created_at))}</div></div></div>
    <div class="where">${rack(locationName(p))}<span class="stock held">Ayrılan <b>${Number(p.remaining_quantity)}</b></span></div>
    <div class="actions"><button class="cancel" data-op="cancel" data-row="${i}">${icon('back')}Rezerveyi iptal et</button></div></article>`;
}
function renderCategories() {
  const values=new Map();
  for(const g of groups) {
    const name=g.first.category?.trim();
    if(name) values.set(key(name),name);
  }
  if(!values.has(category))category='';
  const list=[['','Tümü'],...[...values].sort((a,b)=>a[1].localeCompare(b[1],'tr'))];
  el('categories').hidden=view!=='products'||list.length<3;
  el('categories').innerHTML=list.map(([id,v])=>`<button data-category="${h(id)}" aria-pressed="${id===category}">${h(v)}</button>`).join('');
}
function render() {
  if(!profile)return;
  const products=view==='products';
  el('products').setAttribute('aria-pressed',String(products));
  el('reservations').hidden=!rights.reserve;
  el('reservedTitle').textContent='Rezerveler';
  el('reservations').setAttribute('aria-pressed',String(!products));
  el('search').hidden=!products;
  el('clear').hidden=!el('query').value;
  const terms=fold(el('query').value).split(' ').filter(Boolean);
  const ids=[];
  if(products) {
    groups.forEach((g,i)=>{
      if(category && key(g.first.category)!==category)return;
      if(terms.every(t=>g.search.some(x=>x.includes(t)))) ids.push(i);
    });
  } else reservations.forEach((_,i)=>ids.push(i));
  el('count').textContent=products?`${ids.length} ürün`:`${ids.length} açık rezerve`;
  let empty=!products?'Bekleyen rezerve yok.':groups.length?'Ürün bulunamadı.':'Bu hesap için görünür ürün yok.';
  if(products && groups.length)empty+='<button data-reset>Aramayı temizle</button>';
  el('cards').innerHTML=ids.slice(0,limit).map(i=>products?productCard(groups[i],i):reservedCard(reservations[i],i)).join('')||`<div class="empty">${empty}</div>`;
  el('more').hidden=ids.length<=limit;
}
function forgetView() {
  ++generation;
  el('sheet').close();el('photo').close();el('full').removeAttribute('src');
  profile=null;groups=[];reservations=[];rights={};action=null;
  view='products';category='';limit=24;lastLoad=0;
  el('cards').replaceChildren();el('summary').replaceChildren();el('categories').replaceChildren();el('choices').replaceChildren();
  el('query').value='';el('who').textContent='Garage İstanbul';
  el('app').hidden=el('reloadBtn').hidden=el('logout').hidden=el('toast').hidden=true;
}
async function load({silent=false}={}) {
  if(loading||busy||el('sheet').open)return;
  const seq=++generation;loading=true;
  el('reloadBtn').setAttribute('aria-busy','true');
  if(!silent)status('Stoklar alınıyor…');
  try {
    const data=await api('products');
    if(seq!==generation)return;
    if(profile && data.user.id!==profile.id) {location.reload();return;}
    if(!data.permissions.reserve)view='products';
    const queue=view==='reservations'?await api('reservations'):null;
    if(seq!==generation)return;
    if(queue && queue.user_id!==data.user.id){location.reload();return;}
    profile=data.user;rights=data.permissions;groups=groupProducts(data.products);
    reservations=queue?.reservations||[];
    el('who').textContent=profile.name;
    el('updated').textContent='Güncel · '+new Date().toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'});
    lastLoad=Date.now();
    renderCategories();render();
    el('login').hidden=true;
    el('app').hidden=el('reloadBtn').hidden=el('logout').hidden=false;
    status();
  } catch(err) {
    if(seq!==generation)return;
    forgetView();
    if(err.status===401){
      session.clear();el('login').hidden=false;status('Tekrar giriş yap.',true);
    } else {
      el('logout').hidden=false;
      status(err.status===403?err.message:'Stok alınamadı. Bağlantıyı kontrol et.',true,true);
    }
  } finally { loading=false;el('reloadBtn').setAttribute('aria-busy','false'); }
}

function showAction(op,row) {
  if(!row||loading||busy||el('sheet').open)return;
  el('issue').textContent='';
  const cancel=op==='cancel',entry=op==='entry',p=cancel?row:row.first;
  const title=cancel?'Rezerveyi iptal et':entry?'Stok girişi':'Rezerve et';
  action={op,row,id:cancel?row.id:row.members.length===1?p.id:null};
  el('sheetTitle').textContent=title;
  el('confirm').className=entry?'entry':'reserve';
  el('summary').innerHTML=`<strong>${h(cancel?p.product_name||p.category:text(label(p),car(p),variant(p)))}</strong>`;
  el('amount').value=1;
  el('quantity').hidden=el('amount').disabled=cancel;
  el('racks').disabled=el('racks').hidden=cancel||row.members.length===1;
  if(cancel) {
    el('choices').replaceChildren();
    el('summary').innerHTML+=`<p>${h(locationName(p))} · ${Number(p.remaining_quantity)} adet</p><p>Ayıran: ${h(p.created_by)}</p>
      <p>Bu ürünler tekrar kullanılabilir olacak.</p>`;
    el('confirm').textContent='Evet, iptal et';
    el('confirm').disabled=false;
  } else {
    if(row.members.length===1)el('summary').innerHTML+=`<p>${h(locationName(p))} · Kullanılabilir: ${available(p)}</p>`;
    el('choices').innerHTML=el('racks').hidden?'':row.members.map(m=>`<label>
      <input type="radio" name="place" value="${h(m.id)}" ${!entry&&!available(m)?'disabled':''} required>
      <span>${h(locationName(m))}</span><small>${available(m)} adet</small></label>`).join('');
    updateAmount();
  }
  el('sheet').showModal();
}
function updateAmount() {
  const entry=action.op==='entry',selected=action.row.members.find(p=>p.id===action.id);
  const n=Number(el('amount').value),max=entry?1000000000:selected?available(selected):1000000000;
  el('amount').max=max;
  el('minus').disabled=n<=1;el('plusBtn').disabled=n>=max;
  el('confirm').disabled=!selected||!Number.isInteger(n)||n<1||n>max;
  el('confirm').textContent=!selected?'Önce raf seç':entry?'Stoğa ekle':'Rezerve et';
  el('issue').textContent=n>max?'Bu rafta yeterli stok yok.':!Number.isInteger(n)||n<1?'Adet en az 1 olmalı.':'';
}

function setBusy(value) {
  busy=value;
  el('actionForm').inert=value;
  el('confirm').disabled=value;
  if(value)el('confirm').textContent='Kaydediliyor…';
}
el('actionForm').onsubmit=async e=>{
  e.preventDefault();
  if(!action||busy||el('confirm').disabled||!profile)return;
  const {op,id,row}=action;
  const cancel=op==='cancel';
  const n=Number(cancel?row.remaining_quantity:el('amount').value);
  if(!id||!Number.isSafeInteger(n)||n<1)return;
  const payload=cancel?{reservation_id:id,quantity:n}:{product_id:id,quantity:n};
  const pending='kolay:pending:'+profile.id+':'+op+':'+id+':'+n;
  const original=el('confirm').textContent;
  const seq=generation;
  setBusy(true);
  let refresh=false;
  try {
    const request_id=localStorage.getItem(pending)||crypto.randomUUID();
    localStorage.setItem(pending,request_id);
    const data=await api(op,{...payload,request_id});
    if(data.id!==request_id)throw Error('İşlem numarası doğrulanamadı.');
    localStorage.removeItem(pending);
    if(generation!==seq)return;
    refresh=true;
    toast(data.duplicate?'Bu işlem zaten kaydedilmiş.':n+(op==='entry'?' adet stoğa eklendi.':cancel?' adet rezerve iptal edildi.':' adet rezerve edildi.'));
  } catch(error) {
    if(generation!==seq)return;
    if([400,401,403,404,409].includes(error.status)) {
      localStorage.removeItem(pending);
      refresh=true;
      toast(error.message);
    } else {
      el('issue').textContent='İşlem doğrulanamadı. Aynı işlemi tekrar dene.';
    }
  } finally {
    setBusy(false);el('confirm').textContent=original;
    if(refresh && seq===generation) {
      el('sheet').close();
      await load({silent:true});
    }
  }
};
el('sheet').oncancel=e=>{if(busy)e.preventDefault();};
el('close').onclick=el('dismiss').onclick=()=>{if(!busy)el('sheet').close();};
el('choices').onchange=e=>{action.id=e.target.value;updateAmount();};
el('amount').oninput=updateAmount;
el('minus').onclick=()=>{el('amount').stepDown();updateAmount();};
el('plusBtn').onclick=()=>{el('amount').stepUp();updateAmount();};
el('amount').onfocus=e=>e.target.select();
el('cards').addEventListener('error',event=>{
  const btn=event.target.closest('.picture');
  if(!btn)return;
  if(btn.dataset.enlarge && btn.dataset.enlarge!==event.target.src)event.target.src=btn.dataset.enlarge;
  else btn.outerHTML=picture('');
},true);
el('cards').onclick=e=>{
  const b=e.target.closest('button');
  if(!b)return;
  if(b.hasAttribute('data-reset')){category='';el('query').value='';limit=24;renderCategories();render();return;}
  if(b.dataset.enlarge){
    el('full').src=b.dataset.enlarge;
    el('photo').showModal();return;
  }
  const op=b.dataset.op;
  if(op)showAction(op,(op==='cancel'?reservations:groups)[Number(b.dataset.row)]);
};
el('closePhoto').onclick=()=>el('photo').close();
el('photo').onclose=()=>el('full').removeAttribute('src');
el('categories').onclick=e=>{
  const b=e.target.closest('[data-category]');
  if(!b)return;
  category=b.dataset.category;limit=24;
  for(const item of el('categories').children)item.setAttribute('aria-pressed',String(item===b));
  render();
};
el('query').oninput=()=>{limit=24;render();};
el('clear').onclick=()=>{el('query').value='';el('query').focus();limit=24;render();};
el('search').onsubmit=e=>{e.preventDefault();el('query').blur();render();};
el('more').onclick=()=>{limit+=24;render();};
for(const name of ['products','reservations']){
  el(name).onclick=()=>{
    if(loading||busy||view===name)return;
    view=name;limit=24;el('cards').replaceChildren();
    el('app').hidden=true;
    load();
  };
}
el('reloadBtn').onclick=el('retry').onclick=()=>load();
el('loginForm').onsubmit=async event=>{
  event.preventDefault();
  if(el('loginBtn').disabled)return;
  el('loginBtn').disabled=true;
  status('Giriş yapılıyor…');
  try {
    const data=await session.api('/api/auth/login',{body:{username:el('username').value.trim(),password:el('password').value}});
    if(!data.token)throw Error('Oturum alınamadı.');
    el('password').value='';token=data.token;
    await session.remember();
    el('login').hidden=true;
    await load();
  } catch(err) {
    session.clear();
    status(err.status===401?'Kullanıcı adı veya şifre hatalı.':err.status===429?'Biraz bekleyip tekrar dene.':'Giriş yapılamadı. Bağlantıyı kontrol et.',true);
  } finally {el('loginBtn').disabled=false;}
};
el('logout').onclick=async()=>{
  if(loading||busy)return;
  forgetView();
  status('Çıkış yapılıyor…');
  await session.logout();session.clear();
  el('loginForm').reset();el('login').hidden=false;status();
};
window.addEventListener('storage',e=>{
  if(e.key==='gi_kolay_remember_v1'||e.key===null) {
    const get=v=>{try{return JSON.parse(v)?.refreshToken;}catch{return '';}};
    if(!e.key||get(e.oldValue)!==get(e.newValue)){forgetView();location.reload();}
  }
});
function refreshIfNeeded(){
  if(document.hidden||!profile||busy||el('sheet').open||el('photo').open)return;
  if(Date.now()-lastLoad>45000)load({silent:true});
}
document.addEventListener('visibilitychange',refreshIfNeeded);
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
window.addEventListener('online',()=>{if(session.has()&&el('login').hidden)load({silent:true});});
setInterval(refreshIfNeeded,15000);
if(session.has())load();else{status();el('login').hidden=false;}
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(()=>{});
})();
