import {rpc} from './r200.js';
const key=location.hash.slice(1);
const status=document.getElementById('estado');
const route=document.getElementById('ruta');
const map=document.getElementById('mapa');
const locationLink=document.getElementById('ubicacion');
let last,loading=false;
function showMap(lat,lon) {
 const center=lat.toFixed(4)+','+lon.toFixed(4);
 if(map.dataset.center===center)return;
 map.dataset.center=center;
 const d=.012;
 const params=new URLSearchParams({bbox:[lon-d,lat-d,lon+d,lat+d].join(','),layer:'mapnik',marker:center});
 map.src='https://www.openstreetmap.org/export/embed.html?'+params;
 locationLink.href='https://www.openstreetmap.org/?mlat='+lat+'&mlon='+lon+'#map=15/'+lat+'/'+lon;
}
function render() {
 if(!last){
  map.hidden=true;
  map.removeAttribute('src');
  delete map.dataset.center;
  locationLink.hidden=true;
  route.textContent='';
  return;
 }
 const minutes=Math.max(0,Math.floor((Date.now()-Date.parse(last.actualizado))/60000));
 status.textContent=minutes===0?'Ubicación actualizada hace menos de un minuto.':
  'Última ubicación hace '+minutes+(minutes===1?' minuto.':' minutos.');
 if(minutes>=2)status.textContent+=' Sin actualizaciones recientes.';
 route.textContent=last.origen+' → '+last.destino;
 showMap(last.lat,last.lon);
 map.hidden=false;
 locationLink.hidden=false;
}
async function refresh() {
 if(loading)return;
 loading=true;
 try {
  last=await rpc('r200_rastreo_publico',{p_enlace:key});
  render();
  if(!last)status.textContent='El enlace ya no está activo o el viaje terminó.';
 }catch{
  last=null;
  render();
  status.textContent='Sin conexión. La ubicación volverá a consultarse automáticamente.';
 }finally{loading=false;}
}
if(/^[a-f0-9]{64}$/.test(key)){
 void refresh();
 setInterval(()=>{if(!document.hidden)void refresh();},12000);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
}else status.textContent='Abre el enlace que te compartió el pasajero.';
