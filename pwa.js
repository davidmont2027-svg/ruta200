// Optional installation UI. Reservation and authentication modules remain independent.
const box=document.querySelector('[data-app-install]');
const button=box?.querySelector('[data-install-button]');
const help=box?.querySelector('details');
const status=box?.querySelector('[data-install-status]');
const dismissButton=box?.querySelector('[data-install-dismiss]');
let deferred=null, detected=false, installedHere=false;
const standalone=window.matchMedia('(display-mode: standalone)');
const installedKey='r200-app-instalada';
const dismissKey='r200-ocultar-aviso-instalacion';
function readFlag(key){try{return window.localStorage.getItem(key)==='1';}catch{return false;}}
function writeFlag(key){try{window.localStorage.setItem(key,'1');}catch{}}
function clearFlag(key){try{window.localStorage.removeItem(key);}catch{}}
let dismissed=!!dismissButton&&readFlag(dismissKey);
function sync(){
 const inApp=standalone.matches||navigator.standalone===true;
 if(inApp){installedHere=true;writeFlag(installedKey);}
 if(box)box.hidden=inApp||installedHere||detected||dismissed||readFlag(installedKey);
}
function say(text){if(status)status.textContent=text;}
sync();
standalone.addEventListener?.('change',sync);
window.addEventListener('storage',event=>{
 if(event.key===dismissKey)dismissed=!!dismissButton&&readFlag(dismissKey);
 if(event.key===installedKey||event.key===dismissKey)sync();
});
if(box&&typeof navigator.getInstalledRelatedApps==='function'){
 const manifest=document.querySelector('link[rel="manifest"]')?.href||new URL('./manifest.webmanifest',import.meta.url).href;
 const appId=new URL('./',manifest).href;
 navigator.getInstalledRelatedApps().then(apps=>{
  detected=apps.some(app=>app.platform==='webapp'&&(app.url===manifest||app.id===appId));
  sync();
 }).catch(()=>{});
}
dismissButton?.addEventListener('click',()=>{
 dismissed=true;writeFlag(dismissKey);sync();
});
window.addEventListener('beforeinstallprompt',event=>{
 if(!button)return;
 // A fresh prompt supersedes a previous installation record after uninstalling.
 if(!installedHere){detected=false;clearFlag(installedKey);sync();}
 if(box.hidden)return;
 event.preventDefault();deferred=event;button.textContent='Instalar RUTA 200';
});
window.addEventListener('appinstalled',()=>{deferred=null;installedHere=true;writeFlag(installedKey);sync();});
if(button)button.addEventListener('click',async()=>{
 if(!deferred){if(help){help.hidden=false;help.open=true;}say('Sigue las instrucciones para tu navegador. Si abriste el enlace dentro de otra app, ábrelo primero en Chrome o Safari.');return;}
 const event=deferred;deferred=null;button.disabled=true;
 try{
  await event.prompt();const choice=await event.userChoice;
  say(choice.outcome==='accepted'?'Instalación solicitada. Revisa la confirmación de tu navegador.':'Puedes instalarla después desde el menú de tu navegador.');
 }catch{if(help){help.hidden=false;help.open=true;}say('Usa el menú de tu navegador para instalar RUTA 200.');}
 finally{button.disabled=false;button.textContent='Cómo instalar RUTA 200';}
});
// Only a connection warning; the server remains the source of truth for every booking.
const offline=document.createElement('p');offline.className='app-offline';offline.role='status';offline.hidden=true;
offline.textContent='Sin conexión. Necesitas internet para consultar lugares, reservar y confirmar cambios.';
document.body.prepend(offline);
function connection(){offline.hidden=navigator.onLine!==false;}
window.addEventListener('online',connection);window.addEventListener('offline',connection);connection();
if('serviceWorker' in navigator&&window.isSecureContext){
 window.addEventListener('load',()=>{
  navigator.serviceWorker.register(new URL('./sw.js',import.meta.url),{scope:'./',updateViaCache:'none'}).catch(()=>{
   say('La instalación no pudo prepararse. Puedes seguir usando la página y volver a intentarlo después.');
  });
 });
}
