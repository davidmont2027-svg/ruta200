import {datosRuta,claveRuta,nombreRuta,tarifaRuta} from './rutas.js?v=20261218-juntas350';
import {setupDriverNotifications} from './avisos.js?v=20261129-llegada';
import {passengerSession,samePhone,logoutPassenger} from './pasajero-auth.js';
import {presenceRequest} from './presencia-api.js';
import {rpc,today,token,readLocal,saveLocal,saveTicket,ticketLink,message as baseMessage} from './r200.js?v=20261118-boleto2';
import {fotosVehiculos} from './vehiculos.js';
const $=id=>document.getElementById(id);
function message(el,text,error=false){
 baseMessage(el,text,error);
 el.style.color=error?'#8b2b23':'#28382b';
}
const route=$('ruta'),date=$('fecha'),departure=$('salida'),seats=$('asientos'),button=$('continuar'),status=$('estado-reserva');
const selection=new URLSearchParams(location.search);
let preferredHour=/^\d{2}:\d{2}(?::\d{2})?$/.test(selection.get('hora')||'') ? selection.get('hora') : '';
let trips=[],loading=false,busy=false,version=0,accessReady=false;
const routeKey=()=>route.value==='ida'?'Tepic':route.value==='vuelta'?'Mezcales':claveRuta(route.value);
const origin=()=>datosRuta(routeKey()).origen;
const aplicaModalidad=()=>true;
const modalidad=()=>aplicaModalidad()?document.querySelector('input[name="modalidad"]:checked')?.value||'todas':'todas';
const nombreModalidad=t=>t.modalidad==='media'?'Media autopista':t.modalidad==='libre'?'Carretera libre':aplicaModalidad()?'Carretera por confirmar':'';
const claveSalida=t=>t.hora+(t.modalidad?'|'+t.modalidad:'');
const filtrados=()=>trips.filter(t=>modalidad()==='todas'||t.modalidad===modalidad());
const seleccionados=()=>filtrados().filter(t=>claveSalida(t)===departure.value);
const precio=t=>Number(t?.tarifa_asiento)||tarifaRuta(routeKey(),t?.modalidad);
function mostrarModalidades(){ $('modalidad-reserva').hidden=!aplicaModalidad();for(const card of $('modalidad-reserva').querySelectorAll('.modalidad-card'))card.querySelector('b').textContent='$'+tarifaRuta(routeKey(),card.querySelector('input').value); }
const preview=$('vista-previa-salidas'), previewList=$('vista-previa-lista'), previewStatus=$('vista-previa-estado');
preview.ontoggle=()=>{if(preview.open&&!loading)void load();};
function renderAvailableDepartures(groups){
 previewList.replaceChildren();
 for(const [hour,items] of [...groups].sort(([a],[b])=>a.localeCompare(b))){
  const available=items.reduce((total,trip)=>total+Math.max(0,Number(trip.disponibles)||0),0);
  if(!available)continue;
  const row=document.createElement('li');
  const [hours,minutes]=items[0].hora.split(':');const number=Number(hours);
  row.textContent=(number%12||12)+':'+minutes+(number<12?' a. m.':' p. m.')+' · '+(nombreModalidad(items[0])?nombreModalidad(items[0])+' · ':'')+'$'+precio(items[0])+' · '+available+(available===1?' lugar disponible':' lugares disponibles');
  previewList.append(row);
 }
 previewList.hidden=!previewList.children.length;
 message(previewStatus,previewList.hidden?'No hay salidas con lugares disponibles para esta fecha y recorrido. Prueba otra fecha.':'');
}
const passengerNotices=document.getElementById('activar-avisos')&&setupDriverNotifications({
 passenger:true,
 getToken:async()=> (await passengerSession())?.access_token
});
async function cargarNombresRecientes(session,phone){
 const row=$('nombres-recientes-fila'),select=$('nombres-recientes');
 row.hidden=true;
 try{
  const nombres=await rpc('r200_nombres_recientes',{},session.access_token);
  if(!accessReady||$('telefono').value!==phone||!Array.isArray(nombres)||!nombres.length)return;
  while(select.options.length>1)select.remove(1);
  for(const nombre of nombres){
   const option=document.createElement('option');
   option.value=nombre;option.textContent=nombre;
   select.append(option);
  }
  row.hidden=false;
 }catch{}
}
$('nombres-recientes').onchange=event=>{
 if(!event.target.value)return;
 $('nombre').value=event.target.value;
 $('nombre').setCustomValidity('');
 updateSummary();
};
async function checkAccess(){
 if(busy)return;busy=true;accessReady=false;button.disabled=true;$('contenido').classList.add('hidden');
 $('reintentar-acceso').hidden=true;$('reintentar-acceso').disabled=true;message($('estado-acceso'),'Comprobando tu acceso…');
 try{
  const session=await passengerSession();
  if(!session){location.replace('index.html');return;}
  const result=await presenceRequest({action:'status'});
  if(!result.verified){location.replace('index.html');return;}
  const phone=String(session.phone).replace(/\D/g,'').slice(2);
  if(!/^\d{10}$/.test(phone)){location.replace('index.html');return;}
  $('telefono').value=phone;accessReady=true;$('contenido').classList.remove('hidden');
  $('estado-acceso').hidden=true;$('reintentar-acceso').hidden=true;
  $('permiso-avisos-reserva').hidden=!(navigator.serviceWorker&&window.PushManager&&window.Notification?.permission==='default');
  void passengerNotices?.start();
  void cargarNombresRecientes(session,phone);
 }catch(e){$('estado-acceso').hidden=false;$('reintentar-acceso').hidden=false;message($('estado-acceso'),e.message,true);}
 finally{busy=false;$('reintentar-acceso').disabled=false;}
 if(accessReady)await load();
}
$('reintentar-acceso').onclick=checkAccess;
$('cerrar-pasajero').onclick=async()=>{if(busy)return;busy=true;try{await passengerNotices?.stop({unsubscribe:true});await logoutPassenger();}finally{location.replace('index.html');}};
function options(){
 const requested=preferredHour;
 const previous=requested||departure.value;preferredHour='';departure.replaceChildren();
 const groups=new Map();for(const t of filtrados()){const k=claveSalida(t);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t);}
 renderAvailableDepartures(groups);
 for(const [hour,items] of groups){const o=document.createElement('option');o.value=hour;const available=items.reduce((a,t)=>a+t.disponibles,0);o.textContent=items[0].hora+' — '+(nombreModalidad(items[0])?nombreModalidad(items[0])+' · ':'')+'$'+precio(items[0])+' · '+available+' lugar(es)';o.disabled=!items.some(t=>t.disponibles>=Number(seats.value));departure.append(o);}
 if([...departure.options].some(o=>o.value===previous&&!o.disabled))departure.value=previous;
 else if(requested&&selection.get('modalidad')==='anterior')departure.value='';
 else if(requested){const match=[...departure.options].filter(o=>!o.disabled&&o.value.split('|')[0]===requested.slice(0,5));departure.value=match.length===1?match[0].value:'';}
 else departure.value=previous?'':([...departure.options].find(o=>!o.disabled)?.value||'');
 button.disabled=busy||loading||!departure.value;
 if(!filtrados().length)message(status,'No hay salidas publicadas para esta fecha y recorrido. Consulta otra fecha o atención al cliente.');
 else if(!departure.value)message(status,requested?'La salida elegida ya no tiene espacio para tu grupo. Elige otro horario o fecha.':'No hay un vehículo con esa cantidad de lugares. Prueba con menos asientos u otra fecha.');
 else message(status,'Hora local de '+origin()+'. Disponibilidad sujeta a confirmación al reservar.');
 renderTripCards();
}
function updateSummary(){
 const [y,m,d]=date.value.split('-');
 $('resumen-ruta').textContent=nombreRuta(routeKey());
 $('resumen-fecha').textContent=y&&m&&d?d+'/'+m+'/'+y:'Por elegir';
 const hour=departure.value;
 if(loading)$('resumen-hora').textContent='Consultando…';
 else if(!hour)$('resumen-hora').textContent='Sin salida disponible';
 else{const [h,min]=hour.split('|')[0].split(':');const n=Number(h);$('resumen-hora').textContent=(n%12||12)+(min==='00'?'':':'+min)+' '+(n<12?'a. m.':'p. m.')+' · '+origin();}
 const eligible=loading||!hour?[]:seleccionados().filter(trip=>Number(trip.disponibles)>=Number(seats.value));
 const elegido=eligible[0];
 const tarifa=elegido?precio(elegido):null;
 $('tarifa-reserva').textContent=tarifa?'$'+tarifa+' MXN por asiento · Pago antes de abordar':(!['media','libre'].includes(modalidad())?'$'+tarifaRuta(routeKey())+' – $'+tarifaRuta(routeKey(),'media'):'$'+tarifaRuta(routeKey(),modalidad()))+' MXN por asiento · Pago antes de abordar';
 $('total').textContent=tarifa?'$'+Number(seats.value)*tarifa+' MXN':'—';
 $('resumen-modalidad-fila').hidden=!elegido||!aplicaModalidad();
 $('resumen-modalidad').textContent=elegido?nombreModalidad(elegido):'';
 const points=new Set(eligible.map(trip=>String(trip.punto_encuentro||'').trim()));
 const point=points.size===1?[...points][0]:'';
 $('resumen-encuentro-fila').hidden=!eligible.length;
 $('resumen-encuentro').textContent=point||'Se indica en tu boleto';
 const available=eligible.reduce((sum,trip)=>sum+Number(trip.disponibles),0);
 $('resumen-lugares-fila').hidden=!eligible.length;
 $('resumen-lugares').textContent=String(available);
 $('resumen-nombre').textContent=$('nombre').value.trim()||'Escribe tu nombre';
 $('resumen-asientos').textContent=seats.value+(Number(seats.value)===1?' asiento':' asientos');
}
$('nombre').oninput=updateSummary;
function renderTripCards(){
 updateSummary();
 const list=$('carros-horario');list.replaceChildren();
 const selected=filtrados().filter(t=>!departure.value||claveSalida(t)===departure.value);
 for(const trip of selected){const card=document.createElement('article');card.className='carro-horario';
  const photo=fotosVehiculos[trip.vehiculo_id];if(photo){const img=document.createElement('img');img.src=photo.src;img.alt=photo.alt;card.append(img);}
  const title=document.createElement('strong');title.textContent=trip.conductor||'Conductor por confirmar';
  const car=document.createElement('p');car.textContent=trip.vehiculo||'Vehículo asignado';
  const details=document.createElement('p');details.textContent=trip.hora+' (hora de '+origin()+') · '+trip.disponibles+' lugar(es) · '+(nombreModalidad(trip)?nombreModalidad(trip)+' · ':'')+'$'+precio(trip)+' MXN/asiento';
  card.append(title,car,details);if(trip.punto_encuentro){const point=document.createElement('p');point.textContent='Encuentro: '+trip.punto_encuentro;card.append(point);}list.append(card);
 }
 if(selected.length){const note=document.createElement('p');note.className='muted';note.textContent='Elige tu horario. El carro se asigna al confirmar, según los lugares disponibles.';list.append(note);}
}
departure.onchange=()=>{button.disabled=busy||loading||!departure.value;renderTripCards();};
async function load(){
 if(busy||!accessReady)return;const current=++version;loading=true;button.disabled=true;
 date.min=today(origin());if(!date.value||date.value<date.min)date.value=date.min;
 $('carros-horario').replaceChildren();
 previewList.hidden=true;message(previewStatus,'Consultando salidas disponibles…');
 message(status,'Consultando asientos disponibles…');updateSummary();
 try{const data=await rpc('r200_horarios_modalidad',{p_fecha:date.value,p_origen:routeKey()});if(current!==version)return;trips=data;loading=false;options();}
 catch(e){if(current!==version)return;trips=[];departure.replaceChildren();$('carros-horario').replaceChildren();loading=false;updateSummary();message(status,e.message,true);message(previewStatus,'No se pudieron consultar las salidas. Cierra y abre la lista para reintentar.',true);}
}
const selectedRoute=claveRuta(selection.get('origen'));
route.value=selectedRoute==='Tepic'?'ida':selectedRoute==='Mezcales'?'vuelta':selectedRoute;
date.min=today(origin());
const selectedDate=selection.get('fecha')||'';
const modoEntrada=selection.get('modalidad');
if(aplicaModalidad()&&['media','libre'].includes(modoEntrada)){
 const radio=document.querySelector('input[name="modalidad"][value="'+modoEntrada+'"]');
 if(radio)radio.checked=true;
 if(preferredHour)preferredHour=preferredHour.slice(0,5)+'|'+modoEntrada;
}else if(preferredHour)preferredHour=preferredHour.slice(0,5);
date.value=/^\d{4}-\d{2}-\d{2}$/.test(selectedDate)&&selectedDate>=date.min?selectedDate:date.min;
if(!date.value)date.value=date.min;
const selectedSeats=selection.get('asientos')||'';
if(/^[1-4]$/.test(selectedSeats))seats.value=selectedSeats;
date.onchange=()=>{preferredHour='';return load();};
route.onchange=()=>{mostrarModalidades();departure.replaceChildren();return date.onchange();};
mostrarModalidades();
for(const radio of document.querySelectorAll('input[name="modalidad"]'))radio.onchange=()=>{if(busy)return;departure.replaceChildren();options();};
seats.onchange=options;
$('actualizar').onclick=load;
let avisoSolicitadoAlReservar=false;
function bookingMessage(text,error=false){message(status,text,error);message($('estado-confirmacion'),text,error);}
button.onclick=async()=>{
 if(busy||loading||!accessReady)return;
 const name=$('nombre'),phone=$('telefono');$('abrir-boleto').hidden=true;
 name.setCustomValidity(name.value.trim().length>=2?'':'Escribe el nombre completo.');
 phone.setCustomValidity(/^\d{10}$/.test(phone.value.trim())?'':'Escribe un teléfono de 10 dígitos.');
 if(name.value.trim().length<2||name.value.trim().length>80){bookingMessage('Escribe el nombre completo del pasajero para confirmar tu reservación.',true);name.scrollIntoView?.({behavior:'smooth',block:'center'});name.focus?.();name.reportValidity();return;}
 if(!/^\d{10}$/.test(phone.value.trim())){bookingMessage('No se pudo leer tu teléfono verificado. Vuelve a comprobar tu acceso.',true);return;}
 if(!departure.value){bookingMessage('Selecciona una hora de salida antes de confirmar.',true);return;}
 const amount=Number(seats.value);const candidates=seleccionados().filter(t=>t.disponibles>=amount);
 if(!Number.isInteger(amount)||amount<1||amount>4){bookingMessage('Elige entre 1 y 4 asientos.',true);return;}
 if(!candidates.length){await load();bookingMessage('La disponibilidad cambió. Revisa el horario y los asientos y vuelve a confirmar.',true);return;}
 let session;busy=true;button.disabled=true;button.textContent='COMPROBANDO ACCESO…';bookingMessage('Comprobando tu sesión para confirmar…');
 const activarAvisos=$('activar-avisos');
 const puedeSolicitarAvisos=passengerNotices&&!avisoSolicitadoAlReservar&&
  window.Notification?.permission==='default'&&!activarAvisos.disabled;
 if(puedeSolicitarAvisos){
  avisoSolicitadoAlReservar=true;
  let avisosTimeout;
  try{
   await Promise.race([
    activarAvisos.onclick(),
    new Promise(resolve=>{avisosTimeout=setTimeout(resolve,5000);})
   ]);
  }finally{clearTimeout(avisosTimeout);}
  $('permiso-avisos-reserva').hidden=true;
 }
 try{session=await passengerSession();}catch(e){busy=false;button.disabled=!departure.value;button.textContent='Confirmar mi reservación →';bookingMessage(e.message,true);return;}
 if(!session||!samePhone(session,phone.value)){busy=false;location.replace('index.html');return;}
 const signature=JSON.stringify([name.value.trim(),phone.value.trim(),date.value,routeKey(),departure.value,amount]);
 const pending=readLocal('r200-pendiente',null);
 // Tras una respuesta perdida, conservar también el horario original aunque cambien los cupos.
 const intent=pending?.signature===signature?pending:{signature,key:token(),horario:candidates[0].id};
 const body={p_horario:intent.horario,p_nombre:name.value.trim(),p_telefono:phone.value.trim(),p_asientos:amount,p_clave:intent.key};
 if(!saveLocal('r200-pendiente',intent)){busy=false;bookingMessage('Permite el almacenamiento de este sitio para conservar y recuperar tu boleto antes de reservar.',true);return;}
 busy=true;button.disabled=true;button.textContent='CONFIRMANDO…';
 for(const el of [name,phone,route,date,departure,seats,...document.querySelectorAll('input[name="modalidad"]')])el.disabled=true;
 bookingMessage('Confirmando tu reserva. Espera la respuesta…');
 try{
  const ticket=await rpc('r200_reservar',body,session.access_token);
  if(!ticket||typeof ticket.folio!=='string'||typeof ticket.fecha!=='string')throw new Error('No se pudo leer la confirmación. Conservamos tu solicitud para revisarla.');
  const link=ticketLink(intent.key),fallback=$('abrir-boleto');fallback.href=link;fallback.hidden=false;
  let saved=false;try{saved=saveTicket(intent.key,ticket);}catch{}
  if(saved)saveLocal('r200-pendiente',null);
  bookingMessage('Reserva confirmada. Abriendo tu boleto… Si no abre, pulsa «Abrir mi boleto».');
  try{location.href=link;}catch{bookingMessage('Reserva confirmada. Pulsa «Abrir mi boleto» para verlo.');}
 }catch(e){bookingMessage(e.message+' Tu solicitud pendiente puede revisarse desde Mis boletos.',true);}
 finally{busy=false;for(const el of [name,phone,route,date,departure,seats,...document.querySelectorAll('input[name="modalidad"]')])el.disabled=false;button.textContent='Confirmar mi reservación →';button.disabled=!departure.value;renderTickets();}
};
function renderTickets(){
 const list=$('mis-boletos');list.replaceChildren();const stored=readLocal('r200-tickets',[]);const saved=(Array.isArray(stored)?stored:[]).filter(t=>t&&/^[a-f0-9]{64}$/.test(t.key)&&typeof t.folio==='string'&&typeof t.fecha==='string');const pending=readLocal('r200-pendiente',null);
 if(pending&&/^[a-f0-9]{64}$/.test(pending.key)){const a=document.createElement('a');a.href=ticketLink(pending.key);a.textContent='Revisar mi solicitud pendiente';const p=document.createElement('p');p.append(a);list.append(p);}
 for(const t of saved){const a=document.createElement('a');a.href=ticketLink(t.key);a.textContent=t.fecha+' · Folio '+t.folio.slice(0,8).toUpperCase();const p=document.createElement('p');p.append(a);list.append(p);}
 if(!pending&&!saved.length)list.textContent='Aquí aparecerán los boletos guardados en este dispositivo.';
}
renderTickets();
setInterval(()=>{if(!document.hidden&&!$('contenido').classList.contains('hidden')&&!busy&&!loading)load();},30000);

await checkAccess();
