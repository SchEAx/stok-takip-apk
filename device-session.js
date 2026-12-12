/* Remember this browser with a revocable opaque token, never a saved password. */
(function(){
 'use strict';
 function create(options){
  const {kind,apiBase,getAccess,setAccess}=options;
  const storeKey='gi_'+kind+'_remember_v1',deviceKey=options.deviceKey||('gi_'+kind+'_device_v1');
  let running=null;
  const read=()=>{try{return JSON.parse(localStorage.getItem(storeKey)||'null');}catch{return null;}};
  const write=value=>{if(value)localStorage.setItem(storeKey,JSON.stringify(value));else localStorage.removeItem(storeKey);};
  function id(){let value=localStorage.getItem(deviceKey);if(!value){value=crypto.randomUUID();localStorage.setItem(deviceKey,value);}return value;}
  const prefix=kind==='ekran'?'/device-session':'/api/auth/device';
  const has=()=>!!read()?.refreshToken;
  async function transport(path,{method='POST',body,token=getAccess()}={}){
   const headers={'X-Device-Id':encodeURIComponent(id())};
   if(token)headers[kind==='ekran'?'X-Ekran-Session':'Authorization']=kind==='ekran'?token:'Bearer '+token;
   if(body!==undefined)headers['Content-Type']='application/json';
   const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),30000);
   try{
    const response=await fetch(apiBase+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store',signal:controller.signal});
    const payload=await response.json().catch(()=>({}));
    if(!response.ok){const error=new Error(payload.error?.message||payload.message||'Sunucuya ulaşılamadı');error.status=response.status;throw error;}
    return kind==='ekran'?(payload.data??payload):payload;
   }catch(error){if(!error.status)error.transient=true;throw error;}finally{clearTimeout(timer);}
  }
  function accept(payload,previous=read()){
   if(!payload?.token)throw Error('Sunucu cihaz oturumunu doğrulayamadı');
   setAccess(payload.token);
   const refreshToken=payload.refresh_token||previous?.refreshToken;
   if(refreshToken)write({refreshToken,expiresAt:Number(payload.expires_at)||0});
   return payload;
  }
  async function refresh(){
   if(running)return running;
   const saved=read();if(!saved?.refreshToken)return null;
   running=(async()=>{
    try{return accept(await transport(prefix+'/refresh',{body:{refresh_token:saved.refreshToken,device_id:id()}}),saved);}
    catch(error){if([401,403].includes(error.status)){write(null);setAccess('');}throw error;}
   })();
   try{return await running;}finally{running=null;}
  }
  async function ensure(){const saved=read();if(saved?.refreshToken&&(!getAccess()||Number(saved.expiresAt)<Date.now()+60000))await refresh();}
  async function remember(){if(has())return ensure();if(!getAccess())return null;return accept(await transport(prefix+'/remember',{body:{device_id:id()}}));}
  async function logout(){const saved=read();write(null);if(!saved?.refreshToken)return;try{await transport(prefix+'/logout',{body:{refresh_token:saved.refreshToken,device_id:id()}});}catch(error){console.warn('Cihaz oturumu çevrimiçi kapatılamadı:',error.status||'bağlantı');}}
  async function api(path,options={}){await ensure();return transport(path,options);}
  async function binding(){const saved=read();if(!saved?.refreshToken)return '';return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(saved.refreshToken)))].map(x=>x.toString(16).padStart(2,'0')).join('');}
  return {id,has,refresh,ensure,remember,logout,api,binding,clear(){write(null);setAccess('');},getAccess};
 }
 window.createRememberDeviceSession=create;
 window.showDeviceConnectionRetry=function({retry,changeAccount}){
  document.getElementById('device-connection-retry')?.remove();
  const node=document.createElement('div');node.id='device-connection-retry';node.className='device-connection-retry';node.setAttribute('role','alertdialog');node.setAttribute('aria-label','Sunucu bağlantısı');
  node.innerHTML='<section><h2>Sunucuya bağlanılamadı</h2><p>Bu cihazdaki kayıtlı oturum korunuyor. Bağlantı düzeldiğinde şifre yazmadan tekrar deneyebilirsin.</p><button type="button" data-retry>Yeniden dene</button><button type="button" data-change>Farklı hesapla giriş</button></section>';
  node.querySelector('[data-retry]').onclick=retry;node.querySelector('[data-change]').onclick=async()=>{await changeAccount();node.remove();};document.body.appendChild(node);node.querySelector('[data-retry]').focus();
 };
})();
