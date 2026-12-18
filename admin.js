import {trackingControls,stopTracking} from './rastreo-conductor.js';
import {datosRuta,claveRuta,nombreRuta,rutas,tarifaRuta} from './rutas.js?v=20261218-juntas350';
import {setupPaquetes} from './paquetes-panel.js';
import {setupOperatorPasskeys} from './operator-passkeys.js?v=20261119-compacta1';
import {setupDriverNotifications} from './avisos.js?v=20261207-timbre';
import {createCaptcha} from './captcha.js?v=20261119-wait1';
import {API,KEY,rpc,today,message as baseMessage} from './r200.js';
import {fotosVehiculos} from './vehiculos.js';
const $=id=>document.getElementById(id);let session=null,data=null,busy=false,loading=false,vistaTodos=false,fechaVista='',versionPanel=0;
function message(el,text,error=false){baseMessage(el,text,error);if(el===$('status'))el.style.color=error?'#8c3024':'#294a35';}
try{session=JSON.parse(localStorage.getItem('r200-operador')||sessionStorage.getItem('r200-operador'));if(session){localStorage.setItem('r200-operador',JSON.stringify(session));sessionStorage.removeItem('r200-operador');}}catch{}
let loginCaptcha;
function security(){if(!loginCaptcha){loginCaptcha=createCaptcha('captcha-operador');loginCaptcha.ready.catch(e=>message($('status'),e.message,true));}return loginCaptcha;}
$('reintentar-captcha-operador').onclick=()=>security().reset().catch(e=>message($('status'),e.message,true));

function saveSession(s){session=s;try{s?localStorage.setItem('r200-operador',JSON.stringify(s)):localStorage.removeItem('r200-operador');sessionStorage.removeItem('r200-operador');}catch{}}
let refreshing=null;
async function access(){
 if(!session)throw new Error('Inicia sesión para continuar.');
 if(session.expires_at>Date.now()+60000)return session.access_token;
 if(refreshing)return refreshing;
 const original=session;
 refreshing=(async()=>{
  const res=await fetch(API+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:original.refresh_token})});
  const s=await res.json();
  if(session!==original)throw new Error('La sesión cambió. Vuelve a abrir tu panel.');
  if(!res.ok){if(res.status===400||res.status===401||res.status===403){saveSession(null);throw new Error('La sesión venció. Vuelve a entrar.');}throw new Error('No se pudo renovar la sesión. Revisa tu conexión e intenta de nuevo.');}
  saveSession({...s,expires_at:Date.now()+s.expires_in*1000});return s.access_token;
 })();
 try{return await refreshing;}finally{refreshing=null;}
}
const call=async(name,body)=>rpc(name,body,await access());
let versionRegistro=0, paginaRegistro=0;
function limpiarRegistro(){
 versionRegistro++;
 paginaRegistro=0;
 $('registro-pasajeros').hidden=true;
 $('registro-pasajeros').open=false;
 $('registro-busqueda').value='';
 $('registro-lista').replaceChildren();
 $('registro-estado').textContent='';
}
async function cargarRegistro(){
 if(!data?.administrador||!session)return;
 const version=++versionRegistro, usuario=session.user.id;
 const estado=$('registro-estado'), lista=$('registro-lista');
 const anterior=$('registro-anterior'), siguiente=$('registro-siguiente');
 anterior.disabled=true;siguiente.disabled=true;
 lista.replaceChildren();
 estado.textContent='Consultando registros…';
 try{
  const resultado=await call('r200_registro_pasajeros',{p_busqueda:$('registro-busqueda').value,p_pagina:paginaRegistro});
  if(version!==versionRegistro||usuario!==session?.user?.id||!data?.administrador)return;
  estado.textContent=resultado.encontrados===resultado.total
   ? resultado.total+' personas registradas'
   : resultado.encontrados+' resultados de '+resultado.total+' personas registradas';
  if(!resultado.registros.length)lista.append(p('No hay registros para mostrar.'));
  for(const persona of resultado.registros){
   const fila=document.createElement('article');
   const nombre=document.createElement('strong');
   nombre.textContent=persona.numero+'. '+(persona.nombre||'Sin nombre registrado');
   fila.append(nombre,p(persona.telefono));
   if(persona.fecha_registro)fila.append(p('Registro: '+fechaVisible(persona.fecha_registro)));
   lista.append(fila);
  }
  anterior.disabled=paginaRegistro===0;
  siguiente.disabled=(paginaRegistro+1)*25>=resultado.encontrados;
 }catch(e){if(version===versionRegistro&&usuario===session?.user?.id)message(estado,e.message,true);}
}
$('registro-pasajeros').ontoggle=()=>{if($('registro-pasajeros').open)void cargarRegistro();};
$('registro-filtro').onsubmit=e=>{e.preventDefault();paginaRegistro=0;void cargarRegistro();};
$('registro-anterior').onclick=()=>{if(paginaRegistro>0){paginaRegistro--;void cargarRegistro();}};
$('registro-siguiente').onclick=()=>{paginaRegistro++;void cargarRegistro();};

let versionTransferencias=0;
function limpiarTransferencias(){
 versionTransferencias++;
 $('transferencias-lista').replaceChildren();
 $('transferencias-pendientes').textContent='';
 $('transferencias-estado').textContent='';
 $('cuenta-transferencia-form').reset();
 $('cuenta-transferencia-form').hidden=true;
 $('cuenta-transferencia-estado').textContent='';
 $('cuenta-transferencia-panel').open=false;
 $('transferencias-panel').open=false;
}
async function actualizarTransferencias(){
 const usuario=session?.user?.id,version=++versionTransferencias;
 try{
  const pagos=await call('r200_transferencias',{});
  if(usuario!==session?.user?.id||version!==versionTransferencias||!data)return;
  const pendientes=pagos.filter(pago=>!pago.confirmado_at).length;
  $('transferencias-pendientes').textContent=pendientes?'· '+pendientes+' por verificar':'';
  if(!$('transferencias-panel').open)return;
  const lista=$('transferencias-lista');
  lista.replaceChildren();
  if(!pagos.length)lista.append(p('Todavía no hay transferencias reportadas.'));
  for(const pago of pagos){
   const fila=document.createElement('article');
   fila.append(p(pago.pasajero+' · '+(pago.folio||'Boleto '+pago.id)+' · $'+pago.total+' MXN'),
    p(pago.conductor+' · '+pago.origen+' → '+pago.destino+' · '+fechaVisible(pago.fecha)),
    p('Clave de rastreo: '+pago.rastreo),
    p((pago.confirmado_at?'Pagado por transferencia':'Pago pendiente de verificar')+
     (pago.estado==='cancelada'?' · Reservación cancelada':'')));
   if(!pago.confirmado_at&&pago.puede_confirmar)fila.append(action('Confirmar pago recibido',async()=>{
    if(!confirm('¿Verificaste el abono de $'+pago.total+' MXN en tu cuenta?'))return;
    await call('r200_transferencias',{p_confirmar:pago.id});
    message($('transferencias-estado'),'Pago confirmado.');
   }));
   lista.append(fila);
  }
 }catch(e){if(usuario===session?.user?.id&&version===versionTransferencias&&$('transferencias-panel').open)message($('transferencias-estado'),e.message,true);}
}
$('transferencias-panel').ontoggle=()=>{if($('transferencias-panel').open&&session&&data)void actualizarTransferencias();};
$('transferencias-actualizar').onclick=actualizarTransferencias;
$('cuenta-transferencia-panel').ontoggle=async()=>{
 if(!$('cuenta-transferencia-panel').open||!session||!data)return;
 const usuario=session.user.id;
 try{
  const cuenta=await call('r200_cuenta_transferencia',{});
  if(usuario!==session?.user?.id||!$('cuenta-transferencia-panel').open)return;
  $('cuenta-transferencia-form').hidden=!cuenta;
  if(!cuenta){message($('cuenta-transferencia-estado'),'Disponible para conductores activos.');return;}
  for(const campo of ['banco','titular','clabe'])$('cuenta-'+campo).value=cuenta[campo]||'';
  message($('cuenta-transferencia-estado'),'');
 }catch(e){if(usuario===session?.user?.id)message($('cuenta-transferencia-estado'),e.message,true);}
};
$('cuenta-transferencia-form').onsubmit=e=>{
 e.preventDefault();
 void mutate(async()=>{
  try{
   await call('r200_cuenta_transferencia',{p_banco:$('cuenta-banco').value.trim(),p_titular:$('cuenta-titular').value.trim(),p_clabe:$('cuenta-clabe').value.trim()});
   message($('cuenta-transferencia-estado'),'Cuenta guardada.');
  }catch(e){message($('cuenta-transferencia-estado'),e.message,true);}
 });
};

const paquetes=setupPaquetes(call,()=>data);
async function diagnosticoHuella(detalle){
 try{sessionStorage.setItem('r200-huella-diagnostico',JSON.stringify(detalle));}catch{}
 if(session&&data){try{await call('r200_diagnostico_huella',detalle);sessionStorage.removeItem('r200-huella-diagnostico');}catch{}}
}
function enviarDiagnosticoGuardado(){try{const raw=sessionStorage.getItem('r200-huella-diagnostico');if(raw)void diagnosticoHuella(JSON.parse(raw));}catch{}}
function p(text){const e=document.createElement('p');e.textContent=text;return e;}
async function cargarConteoBoletos(){
 const box=$('conteo-boletos'),usuario=session?.user?.id;
 box.textContent='Consultando boletos…';
 try{
  const totales=await call('r200_conteo_boletos');
  if(!session||session.user?.id!==usuario)return;
  box.replaceChildren(...totales.map(total=>p(total.nombre+' · Semana: '+total.semana+' · Mes: '+total.mes+' · Año: '+total.anio)));
  if(!totales.length)box.textContent='No hay conductores para mostrar.';
 }catch{
  if(session&&session.user?.id===usuario)box.textContent='No se pudo consultar el conteo. Intenta de nuevo.';
 }
}
$('estadisticas-boletos').ontoggle=()=>{if($('estadisticas-boletos').open)void cargarConteoBoletos();};
$('actualizar-conteo').onclick=cargarConteoBoletos;
function action(label,fn){const e=document.createElement('button');e.className='small';e.textContent=label;e.onclick=()=>mutate(fn);return e;}
function showMaintenance(error){
 if(!error?.message?.startsWith('Aplicación en mantenimiento'))return false;
 void avisos.stop();data=null;paquetes.reset();limpiarTransferencias();limpiarRegistro();$('panel').hidden=true;$('login-panel').hidden=true;$('mantenimiento-panel').hidden=false;
 for(const id of ['horarios-proximos','horarios-pasados','horarios-cancelados','jornada-proxima-contenido','conteo-boletos','reservaciones','pasajeros','flota','conductor'])$(id).replaceChildren();
 message($('status'),'');return true;
}
async function mutate(fn){if(busy)return;busy=true;for(const b of document.querySelectorAll('button'))b.disabled=true;try{await fn();await load(true);return true;}catch(e){if(!showMaintenance(e))message($('status'),e.message,true);}finally{busy=false;for(const b of document.querySelectorAll('button'))b.disabled=false;}}
async function load(force=false){
 if(loading&&!force)return;loading=true;const version=++versionPanel;
 try{const next=await call('r200_panel');if(version!==versionPanel)return;const changed=JSON.stringify(next)!==JSON.stringify(data)||fechaVista!==today('Tepic')+today('Mezcales');data=next;paquetes.sync();$('registro-pasajeros').hidden=!data.administrador;void actualizarTransferencias();$('mantenimiento-panel').hidden=true;$('login-panel').hidden=true;$('panel').hidden=false;$('crear-panel').hidden=!data.conductores.length;if(changed)render();else renderJornada();avisos.updateReservations(data.reservaciones);void avisos.start();enviarDiagnosticoGuardado();message($('status'),'Panel actualizado · '+(data.administrador?'Administrador':'Conductor'));}
 catch(e){if(version!==versionPanel||showMaintenance(e))return;if(!session){$('panel').hidden=true;$('login-panel').hidden=false;security();}message($('status'),e.message,true);}
 finally{if(version===versionPanel)loading=false;}
}
function fechaVisible(fecha){const [y,m,d]=fecha.split('-');return d+'/'+m+'/'+y;}
const diasSemana=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
function fechaProximaSalida(fecha,origen){
 const hoy=today(origen);
 if(fecha===hoy)return 'Hoy';
 // Las fechas ya son locales al origen. Usar UTC aquí evita que la zona del dispositivo cambie el día.
 const diaActual=new Date(hoy+'T00:00:00Z');
 const salida=new Date(fecha+'T00:00:00Z');
 const diasHastaSalida=(salida-diaActual)/86400000;
 const desdeLunes=(diaActual.getUTCDay()+6)%7;
 return diasHastaSalida>=0&&diasHastaSalida<7-desdeLunes
  ?diasSemana[salida.getUTCDay()]
  :fechaVisible(fecha);
}
function horaVisible(hora){const [h,m]=hora.split(':');const n=Number(h);return (n%12||12)+(m==='00'?'':':'+m)+' '+(n<12?'a. m.':'p. m.');}
function propios(){return data.mis_conductores||(!data.administrador?data.conductores.map(c=>c.id):[]);}
function visible(h){return !data.administrador||vistaTodos||propios().includes(h.conductor_id);}
$('vista-mis-viajes').onclick=()=>{vistaTodos=false;render();};
$('vista-todos-carros').onclick=()=>{
 if(!data?.administrador)return;
 vistaTodos=true;
 render();
 abrirVista('viajes');
};
function grupoViaje(h){const hoy=today(h.origen);return h.fecha<hoy?'pasados':h.fecha>hoy?'proximos':'hoy';}
const filtrosViajes={
 proximos:'No tienes próximos viajes.',
 pasados:'No tienes viajes anteriores.',
 cancelados:'No tienes viajes cancelados.'
};
let filtroViajes='proximos';
function cambiarFiltroViajes(filtro){
 filtroViajes=filtro;
 if(data)renderMisViajes();
}
for(const filtro of Object.keys(filtrosViajes))$('filtro-'+filtro).onclick=()=>cambiarFiltroViajes(filtro);

function render(){
 fechaVista=today('Tepic')+today('Mezcales');
 const conductorPropio=data.conductores.find(c=>propios().includes(c.id));
 $('jornada-saludo').textContent=conductorPropio?'Hola, '+conductorPropio.nombre:'Hola, conductor';$('jornada-rol').hidden=!data.administrador;
 $('vistas-administrador').hidden=!data.administrador;
 $('vista-mis-viajes').disabled=!vistaTodos;$('vista-todos-carros').disabled=vistaTodos;
 $('salidas-titulo').textContent=vistaTodos?'Salidas de todos los carros':'Mis salidas';
 const selected=$('conductor').value;$('conductor').replaceChildren();for(const c of data.conductores){if(data.administrador&&!vistaTodos&&!propios().includes(c.id))continue;const v=data.vehiculos.find(x=>x.id===c.vehiculo_id);if(!v?.activo)continue;const o=document.createElement('option');o.value=c.id;o.textContent=c.nombre+' · '+v.modelo+' '+v.color;$('conductor').append(o);}if(selected&&data.conductores.some(c=>String(c.id)===selected&&(vistaTodos||!data.administrador||propios().includes(c.id))))$('conductor').value=selected;else if(borrador?.conductor&&data.conductores.some(c=>String(c.id)===borrador.conductor&&(vistaTodos||!data.administrador||propios().includes(c.id))))$('conductor').value=borrador.conductor;else if(propios().length)$('conductor').value=propios()[0];
 $('conductor').disabled=!data.administrador;
 renderFleet();renderMisViajes();mostrarEncuentros();renderReservations();renderPassengers();renderJornada();
}
function fechaTarjeta(h){
 const hoy=today(h.origen);
 if(h.fecha===hoy)return 'Hoy';
 const siguiente=new Date(hoy+'T00:00:00Z');
 siguiente.setUTCDate(siguiente.getUTCDate()+1);
 if(h.fecha===siguiente.toISOString().slice(0,10))return 'Mañana';
 const etiqueta=new Intl.DateTimeFormat('es-MX',{weekday:'short',day:'numeric',month:'short',year:h.fecha.slice(0,4)===hoy.slice(0,4)?undefined:'numeric',timeZone:'UTC'}).format(new Date(h.fecha+'T00:00:00Z'));
 return etiqueta.charAt(0).toUpperCase()+etiqueta.slice(1);
}
function agruparSalidasPorCarro(lista,horarios,expanded){
 const grupos=new Map();
 for(const c of data.conductores){
  const v=data.vehiculos.find(v=>v.id===c.vehiculo_id);
  if(v?.activo)grupos.set(v.id,{conductor:c.nombre,vehiculo:v.modelo,horarios:[]});
 }
 for(const salida of horarios){
  if(!grupos.has(salida.vehiculo_id)){
   const v=data.vehiculos.find(v=>v.id===salida.vehiculo_id);
   grupos.set(salida.vehiculo_id,{conductor:salida.conductor_nombre,vehiculo:v?.modelo||salida.vehiculo_nombre,horarios:[]});
  }
  grupos.get(salida.vehiculo_id).horarios.push(salida);
 }
 const listas=new Map();
 for(const [id,grupo] of grupos){
  const carro=document.createElement('details');
  carro.className='resumen-mis-viajes salidas-por-carro';
  carro.id='salidas-carro-'+id;
  carro.open=expanded.has(carro.id);
  const resumen=document.createElement('summary');
  const nombre=document.createElement('strong');
  nombre.textContent=(grupo.vehiculo||'Vehículo '+id)+(grupo.conductor?' · '+grupo.conductor:'');
  const cantidad=document.createElement('span');
  cantidad.textContent=grupo.horarios.length===1?'1 salida':grupo.horarios.length+' salidas';
  resumen.append(nombre,cantidad);
  const viajes=document.createElement('div');
  viajes.className='lista-mis-viajes salidas-del-carro';
  if(!grupo.horarios.length)viajes.append(p(filtrosViajes[filtroViajes]));
  carro.append(resumen,viajes);
  lista.append(carro);
  listas.set(id,viajes);
 }
 return listas;
}
function renderMisViajes(){
 const expanded=new Set([...document.querySelectorAll('.resumen-mis-viajes[open],.pasajeros-salida[open],.administrar-viaje[open]')].map(el=>el.id));
 for(const filtro of Object.keys(filtrosViajes)){
  const lista=$('horarios-'+filtro);
  lista.hidden=filtro!==filtroViajes;
  $('filtro-'+filtro).setAttribute('aria-pressed',String(filtro===filtroViajes));
  lista.replaceChildren();
 }
 const lista=$('horarios-'+filtroViajes),ahora=Date.now();
 const ordenadas=data.horarios.filter(visible).filter(h=>{
  const grupo=h.cancelado_at?'cancelados':salidaInstante(h)>ahora?'proximos':'pasados';
  return grupo===filtroViajes;
 }).sort((a,b)=>{
  const orden=salidaInstante(a)-salidaInstante(b);
  return filtroViajes==='proximos'?orden:-orden;
 });
 const agrupadas=data.administrador&&vistaTodos?agruparSalidasPorCarro(lista,ordenadas,expanded):null;
 for(const h of ordenadas){
  const tarjeta=document.createElement('details');
  tarjeta.className='resumen-mis-viajes';
  tarjeta.id='viaje-'+h.id;
  tarjeta.open=expanded.has(tarjeta.id);
  const resumen=document.createElement('summary');
  const fecha=document.createElement('strong');fecha.className='fecha-mis-viajes';fecha.textContent=fechaTarjeta(h);
  const recorrido=document.createElement('span');recorrido.className='ruta-mis-viajes';
  const origen=document.createElement('span'),destino=document.createElement('span');
  origen.textContent=horaVisible(h.hora_salida)+' · '+h.origen;
  destino.textContent=h.destino;
  recorrido.append(origen,destino);
  const c=data.conductores.find(c=>c.id===h.conductor_id),v=data.vehiculos.find(v=>v.id===h.vehiculo_id);
  const identidad=document.createElement('span');identidad.className='pie-mis-viajes';
  const carro=document.createElement('span');
  carro.textContent=(h.conductor_nombre||c?.nombre||'Conductor por confirmar')+' · '+(v?.modelo||h.vehiculo_nombre||'Vehículo '+h.vehiculo_id);
  const futura=salidaInstante(h)>ahora;
  const ocupados=Number(h.cupos_ocupados),disponibles=Math.max(0,Number(h.cupos_totales)-ocupados);
  const estado=document.createElement('span');estado.className='cupos-mis-viajes';
  estado.textContent=h.cancelado_at?'Cancelado':!h.activo?'Cerrado':!futura?ocupados+' reservados':disponibles?disponibles+' libres · '+ocupados+' reservados':'Completo · '+ocupados+' reservados';
  identidad.append(carro,estado);
  resumen.append(fecha,recorrido,identidad);
  if(h.modalidad){const modo=document.createElement('span');modo.textContent=etiquetaModalidad(h.modalidad)+' · $'+tarifaRuta(h.origen==='Tepic'&&h.destino==='Las Juntas, Puerto Vallarta'?'Tepic a Las Juntas':h.origen,h.modalidad)+' MXN/asiento';resumen.append(modo);}
  tarjeta.append(resumen);

  const disclosure=tripPassengerList(h);tarjeta.append(disclosure);disclosure.open=expanded.has(disclosure.id);
  const administrar=document.createElement('details');administrar.className='administrar-viaje';administrar.id='administrar-viaje-'+h.id;administrar.open=expanded.has(administrar.id);
  const summary=document.createElement('summary');summary.textContent='Administrar viaje';administrar.append(summary);
  if(h.activo&&futura)administrar.append(cambiarHora(h));
  if(!h.cancelado_at&&futura){const cancel=action('Cancelar viaje completo',()=>cancelarViaje(h));cancel.className='small cancelar-viaje';administrar.append(cancel);}
  if(h.punto_encuentro)administrar.append(p('Encuentro: '+h.punto_encuentro));
  if(h.activo&&futura)administrar.append(ajusteAsientos(h));
  if(data.administrador&&h.activo&&futura)administrar.append(action('Cerrar nuevas reservas',async()=>{if(confirm('¿Cerrar esta salida a nuevas reservas? Los boletos se conservan.'))await call('r200_cerrar_horario',{p_horario:h.id});}));
  if(administrar.children.length>1)tarjeta.append(administrar);
  (agrupadas?.get(h.vehiculo_id)||lista).append(tarjeta);
 }
 if(!lista.children.length)lista.append(p(filtrosViajes[filtroViajes]));
}
function tripPassengerList(h){
 const details=document.createElement('details');details.className='pasajeros-salida';details.id='pasajeros-salida-'+h.id;
 const summary=document.createElement('summary');summary.textContent='Ver pasajeros · '+h.cupos_ocupados+' reservado'+(Number(h.cupos_ocupados)===1?'':'s');
 const list=document.createElement('div');list.className='lista-viajeros';
 details.append(summary,list);let loading=false;
 details.ontoggle=async()=>{
  if(!details.open||loading)return;loading=true;list.replaceChildren(p('Consultando pasajeros…'));
  try{
   const passengers=await call('r200_pasajeros_salida',{p_horario:h.id});
   if(!Array.isArray(passengers))throw new Error('No se pudo consultar esta salida.');
   const closure=salidaInstante(h)<=Date.now()&&!h.cancelado_at
    ?await call('r200_cierre_viaje',{p_horario:h.id}):null;
   const cambio=!h.cancelado_at&&!closure
    ?await call('r200_aviso_cambio_hora',{p_horario:h.id}).catch(()=>null):null;
   const llegadas=await call('r200_llegadas_pasajeros',{p_horario:h.id}).catch(()=>[]);
   list.replaceChildren();
   if(cambio?.reservas.length)list.append(p('Horario actualizado · '+horaVisible(cambio.anterior)+' → '+horaVisible(cambio.nueva)+' (hora de '+h.origen+').'));
   if(closure?.finalizado)list.append(p('Viaje completado'));
   if(!h.cancelado_at&&!closure?.finalizado&&Math.abs(salidaInstante(h)-Date.now())<=2*3600000&&passengers.some(person=>person.estado==='confirmada')){
    const arrived=document.createElement('button');arrived.type='button';arrived.textContent='Ya llegué';
    const links=document.createElement('div');links.hidden=true;
    arrived.setAttribute('aria-expanded','false');
    arrived.onclick=()=>{links.hidden=!links.hidden;arrived.setAttribute('aria-expanded',String(!links.hidden));};
    const used=new Set();
    for(const person of passengers){
     const phone=numeroWhatsApp(person.telefono);
     if(person.estado!=='confirmada'||!phone||used.has(phone))continue;
     used.add(phone);
     const text='Hola, soy tu conductor de RUTA 200. Ya llegué '+(h.punto_encuentro?'a '+h.punto_encuentro:'al punto de encuentro')+'. Viaje '+h.origen+' → '+h.destino+' de las '+horaVisible(h.hora_salida)+' (hora de '+h.origen+').';
     const link=document.createElement('a');link.href='https://wa.me/'+phone+'?text='+encodeURIComponent(text);
     link.target='_blank';link.rel='noopener noreferrer';link.textContent='Avisar a '+person.nombre+' por WhatsApp';
     links.append(p(''));links.lastChild.append(link);
    }
    if(used.size)list.append(arrived,links);
   }
   if(!passengers.length)list.append(p('Esta salida todavía no tiene reservaciones activas.'));
   for(const person of passengers){
    const row=document.createElement('div');row.className='viajero';
    const name=document.createElement('strong');name.textContent=person.nombre;
    row.append(name,p(person.asientos+(Number(person.asientos)===1?' asiento':' asientos')+' · '+(person.estado==='ausente'?'Ausencia registrada':'Reservación confirmada')));
    const phone=String(person.telefono||'').replace(/\D/g,'');
    row.append(p('Teléfono: '+(phone||'No disponible')));
    if(llegadas.includes(person.id))row.append(p('Ya llegó al punto de encuentro'));
    const contacts=contactosPasajero(phone,person.nombre,h,person.estado,null,cambio?.reservas.includes(person.id)?cambio:null);if(contacts)row.append(contacts);
    if(person.id&&person.estado==='confirmada'&&salidaInstante(h)>Date.now())row.append(botonCancelarReserva(person.id,person.nombre,phone,h));
    if(closure){
     const record=closure.pasajeros.find(item=>item.id===person.id);
     if(record?.abordo&&person.estado==='confirmada')row.append(p('Abordó'));
     if(person.estado==='confirmada'&&!closure.finalizado){
      if(!record?.abordo){
       row.append(closureAction('Abordó',async()=>call('r200_cierre_viaje',{p_horario:h.id,p_accion:'abordar',p_reserva:person.id})));
       row.append(closureAction('Registrar ausencia',async()=>{
        const motivo=motivoCancelacion('Motivo de la ausencia:');
        if(motivo!==null)await call('r200_ausencia',{p_reservacion:person.id,p_ausente:true,p_motivo:motivo});
       }));
      }
     }
     if((closure.finalizado||closure.puede_calificar)&&record?.abordo&&person.estado==='confirmada'){
      if(record.estrellas)row.append(p('Reseña del pasajero: '+record.estrellas+' de 5'+(record.comentario?' · '+record.comentario:'')));
      if(record.nota_chofer)row.append(p('Nota del conductor: '+record.nota_chofer));
      if(record.nota_admin)row.append(p('Seguimiento de administración: '+record.nota_admin));
      row.append(closureAction(data.administrador?'Registrar seguimiento':'Calificar a mi pasajero',async()=>{
       const note=prompt('¿Cómo fue el viaje con este pasajero? (Hasta 500 caracteres)',(data.administrador?record.nota_admin:record.nota_chofer)||'');
       if(note?.trim())await call('r200_cierre_viaje',{p_horario:h.id,p_accion:'nota',p_reserva:person.id,p_nota:note});
      }));
     }
    }
    list.append(row);
   }
   if(closure&&!closure.finalizado){
    try {
     if(await call('r200_rastreo_conductor',{p_horario:h.id,p_accion:'ver'}))list.append(trackingControls(h.id,call));
    }catch(error){ console.warn('No se pudo consultar el rastreo',error.message); }
   }
   if(closure&&!closure.finalizado)list.append(closureAction('Finalizar viaje',async()=>{
    if(confirm('¿Confirma que el viaje ya terminó?')){
     await call('r200_cierre_viaje',{p_horario:h.id,p_accion:'finalizar'});
     await stopTracking(h.id,call).catch(()=>{});
    }
   }));
   function closureAction(label,work){
    const control=document.createElement('button');control.type='button';control.textContent=label;
    control.onclick=async()=>{
     if(busy)return;
     busy=true;control.disabled=true;
     try{await work();await details.ontoggle();}
     catch(error){list.append(p(error.message));}
     finally{busy=false;control.disabled=false;}
    };
    return control;
   }
  }catch(e){if(!showMaintenance(e))list.replaceChildren(p(e.message+' Cierra y vuelve a abrir para reintentar.'));}
  finally{loading=false;}
 };
 return details;
}
function motivoCancelacion(texto){const value=prompt(texto);if(value===null)return null;const reason=value.trim();if(reason.length<3||reason.length>240)throw Error('Escribe un motivo de 3 a 240 caracteres.');return reason;}
async function cancelarViaje(h){
 if(!confirm('¿Cancelar COMPLETAMENTE este viaje? Se cancelarán todas sus reservaciones y se liberarán sus lugares.'))return;
 const motivo=motivoCancelacion('Motivo de la cancelación del viaje (lo verá el pasajero en su boleto):');if(motivo===null)return;
 const result=await call('r200_cancelar_viaje',{p_horario:h.id,p_motivo:motivo});
 if(result?.cancelado!==true)throw Error('No se pudo confirmar la cancelación del viaje.');
 // Reflejar la respuesta confirmada aun cuando la siguiente recarga falle.
 if(data){
  const canceladoAt=new Date().toISOString();
  data={...data,
   horarios:data.horarios.map(viaje=>viaje.id===h.id?{...viaje,activo:false,cancelado_at:viaje.cancelado_at||canceladoAt,cupos_ocupados:0}:viaje),
   reservaciones:data.reservaciones.map(reserva=>reserva.horario_id===h.id&&reserva.estado==='confirmada'?{...reserva,estado:'cancelada'}:reserva)
  };
  renderMisViajes();
  renderReservations();
  renderJornada();
 }
 message($('status'),'Viaje cancelado. '+result.reservas_canceladas+' reservación(es) cancelada(s). Abre Reservaciones para avisar a los pasajeros por WhatsApp.');
}
function numeroWhatsApp(phone){
 const digits=String(phone||'').replace(/\D/g,'');
 const international=digits.length===10?'52'+digits:digits;
 return /^52[0-9]{10}$/.test(international)?international:null;
}
function enlaceCancelacionWhatsApp(international,name,trip,folio){
 const aviso=trip?.cancelado_at?'Tu salida fue cancelada.':'Tu reservación fue cancelada.';
 const detalles=trip
  ?'\nViaje: '+trip.origen+' → '+trip.destino+'.\nSalida: '+fechaVisible(trip.fecha)+' a las '+horaVisible(trip.hora_salida)+' (hora de '+trip.origen+').'
  :'';
 const text='Hola, '+name+'. Te avisamos de parte de Ruta 200. '+aviso+detalles
  +(folio?'\nFolio: '+folio+'.':'')
  +'\nSi necesitas ayuda para encontrar otra salida, responde a este mensaje.';
 return 'https://wa.me/'+international+'?text='+encodeURIComponent(text);
}
function botonCancelarReserva(id,nombre,phone,trip,folio){
 const international=numeroWhatsApp(phone);
 return action(international?'Cancelar y enviar mensaje por WhatsApp':'Cancelar esta reservación',
  ()=>cancelarReserva(id,nombre,international,trip,folio));
}
async function cancelarReserva(id,nombre,international,trip,folio){
 const aviso=international?' Se abrirá WhatsApp con el mensaje listo para enviar.':'';
 if(!confirm('¿Cancelar la reservación de '+nombre+'? Sus lugares volverán a estar disponibles.'+aviso))return;
 const motivo=motivoCancelacion('Motivo de cancelación (lo verá el pasajero en su boleto):');if(motivo===null)return;
 const boleto=await call('r200_cancelar_reserva_conductor',{p_reservacion:id,p_motivo:motivo});
 if(boleto?.estado!=='cancelada')throw Error('No se pudo confirmar la cancelación de la reservación.');
 message($('status'),'Reservación cancelada y lugares liberados.');
 if(international)location.assign(enlaceCancelacionWhatsApp(international,nombre,trip,boleto.folio||folio));
}
function contactosPasajero(phone,name='pasajero',trip=null,status='',cancelacion=null,cambio=null){
 const international=numeroWhatsApp(phone);
 if(!international)return null;
 const links=document.createElement('div');links.className='contacto-viajero';
 const whatsapp='https://wa.me/'+international;
 const options=[['Llamar','tel:+'+international,'contacto-llamar.svg'],['WhatsApp',whatsapp,'contacto-whatsapp.svg']];
 if(status==='confirmada'&&trip?.activo&&!trip.cancelado_at&&salidaInstante(trip)>Date.now()){
  const text='Hola, '+name+'. Te recordamos tu viaje con RUTA 200.\n'
   +trip.origen+' → '+trip.destino+'\n'
   +'Salida: '+fechaVisible(trip.fecha)+' a las '+horaVisible(trip.hora_salida)+' (hora de '+trip.origen+').'
   +(trip.punto_encuentro?'\nPunto de encuentro: '+trip.punto_encuentro+'.':'')
   +'\nTen tu boleto a la mano. ¡Buen viaje!';
  options.push(['Enviar recordatorio por WhatsApp',whatsapp+'?text='+encodeURIComponent(text),'contacto-whatsapp.svg']);
 }
 if(cambio&&status==='confirmada'){
  const text='Hola, '+name+'. Cambió tu horario de RUTA 200.\n'
   +trip.origen+' → '+trip.destino+' · '+fechaVisible(trip.fecha)+'\n'
   +'Hora anterior: '+horaVisible(cambio.anterior)+'\n'
   +'Nueva salida: '+horaVisible(cambio.nueva)+' (hora de '+trip.origen+').'
   +(trip.punto_encuentro?'\nPunto de encuentro: '+trip.punto_encuentro+'.':'')
   +'\nTu reservación sigue confirmada. Si necesitas ayuda, responde a este mensaje.';
  options.push(['Avisar cambio por WhatsApp',whatsapp+'?text='+encodeURIComponent(text),'contacto-whatsapp.svg']);
 }
 if(cancelacion)options.push(['Avisar cancelación por WhatsApp',enlaceCancelacionWhatsApp(international,name,trip,cancelacion.folio),'contacto-whatsapp.svg']);
 for(const [label,href,icon] of options){
  const link=document.createElement('a');link.href=href;link.className=href.startsWith('https://wa.me/')?'contacto-whatsapp':'contacto-llamar';link.ariaLabel=label+' a '+name;link.title=label+' a '+name;
  const image=document.createElement('img');image.src='icons/'+icon;image.alt='';image.width=22;image.height=22;const text=document.createElement('span');text.textContent=label;link.append(image,text);
  if(href.startsWith('https://wa.me/')){link.target='_blank';link.rel='noopener noreferrer';}
  links.append(link);
 }
 return links;
}
function renderFleet(){
 $('flota-panel').hidden=!data.administrador||!vistaTodos;const list=$('flota');list.replaceChildren();
 for(const c of data.conductores){
  const v=data.vehiculos.find(x=>x.id===c.vehiculo_id);
  if(!v)continue;
  const card=document.createElement('article');
  const esVersaAzael=c.nombre.trim().toLowerCase()==='azael' &&
   v.modelo.toLowerCase().includes('versa') && /v[-–\s]?drive/i.test(v.modelo) &&
   v.color.trim().toLowerCase()==='azul';
  const esGrandI10Eduardo=v.id===8 && v.marca==='Hyundai' && v.modelo==='Grand i10';
  const fotoGrandI10={src:'vehiculos/grand-i10-blanco-eduardo.webp',alt:'Imagen de referencia del Hyundai Grand i10 blanco 2026 frente al mar'};
  const photo=esVersaAzael
   ? {src:'vehiculos/versa-vdrive-azul-azael.webp',alt:'Imagen de referencia del Nissan Versa V-Drive 2022 azul'}
   : (esGrandI10Eduardo ? fotoGrandI10 : fotosVehiculos[v.id]);
  const fondoPlayero={
   1:{position:'left',alt:'MG5 blanco de Blanca frente al mar'},
   5:{position:'right',alt:'Nissan Versa azul de Francisco frente al mar'}
  }[v.id];
  if(fondoPlayero){
   const image=document.createElement('div');
   image.setAttribute('role','img');
   image.setAttribute('aria-label',fondoPlayero.alt);
   image.style.cssText='width:min(100%, 180px);aspect-ratio:1;margin-inline:auto;border-radius:10px;background-size:200% 100%;background-repeat:no-repeat';
   image.style.backgroundImage='url("vehiculos/blanca-francisco-playa.png")';
   image.style.backgroundPosition=fondoPlayero.position+' center';
   card.append(image);
  }else if(photo){
   const img=document.createElement('img');
   img.src=photo.src;
   img.alt=photo.alt;
   img.style.cssText='width:100%;height:180px;object-fit:contain;border-radius:10px';
   card.append(img);
  }
  const name=document.createElement('strong');
  name.textContent=c.nombre;
  const modelo=esVersaAzael ? 'Versa V-Drive 2022' : v.modelo;
  const anio=esGrandI10Eduardo ? ' '+v.anio : '';
  card.append(name,p(v.marca+' '+modelo+anio+' · '+v.color));
  list.append(card);
 }
 if(data.administrador&&vistaTodos&&!list.children.length)list.append(p('No hay conductores activos con vehículo asignado.'));
}
function renderReservations(){
 if(!data)return;const list=$('reservaciones');list.replaceChildren();const query=$('buscar').value.trim().toLocaleLowerCase('es');
 for(const r of data.reservaciones){if(!vistaTodos&&data.administrador&&!data.horarios.some(h=>h.id===r.horario_id&&visible(h)))continue;if(![r.nombre_pasajero,r.telefono_pasajero,r.folio].join(' ').toLocaleLowerCase('es').includes(query))continue;const h=data.horarios.find(x=>x.id===r.horario_id);const a=document.createElement('article');a.append(p(r.nombre_pasajero+' · '+r.telefono_pasajero),p((h?h.fecha+' '+h.hora_salida.slice(0,5)+' '+h.origen+' → '+h.destino:'Salida #'+r.horario_id)+' · '+r.asientos+' asiento(s) · '+r.estado),p('Folio: '+r.folio));const contacts=contactosPasajero(r.telefono_pasajero,r.nombre_pasajero,h,r.estado,
  r.estado==='cancelada'&&r.cancelada_por?r:null);if(contacts)a.append(contacts);
 if(r.estado==='confirmada'&&h&&salidaInstante(h)>Date.now())a.append(botonCancelarReserva(r.id,r.nombre_pasajero,r.telefono_pasajero,h,r.folio));
 if(r.motivo_cancelacion)a.append(p('Motivo de cancelación: '+r.motivo_cancelacion));
 if(r.estado==='confirmada')a.append(action('Registrar ausencia',async()=>{const reason=prompt('Motivo de la ausencia (solo después de la salida):');if(reason)await call('r200_ausencia',{p_reservacion:r.id,p_ausente:true,p_motivo:reason});}));
 if(data.administrador&&r.estado==='ausente')a.append(action('Corregir ausencia',async()=>{const reason=prompt('Explica por qué se corrige esta ausencia:');if(reason)await call('r200_ausencia',{p_reservacion:r.id,p_ausente:false,p_motivo:reason});}));list.append(a);
 }if(!list.children.length)list.textContent='No hay reservaciones que mostrar.';
}
function renderPassengers(){
 if(!data)return;const list=$('pasajeros');list.replaceChildren();const query=$('buscar-pasajero').value.trim().toLocaleLowerCase('es');
 for(const person of data.pasajeros){if(!(person.nombre+' '+person.telefono).toLocaleLowerCase('es').includes(query))continue;const a=document.createElement('article');a.append(p(person.nombre+' · '+person.telefono),p(person.ausencias+' ausencia(s) desde la última reactivación · '+(person.suspendido?'SUSPENDIDO':'Activo')));if(person.motivo_suspension)a.append(p(person.motivo_suspension));
 for(const h of data.historial.filter(x=>x.telefono_pasajero===person.telefono))a.append(p(new Date(h.fecha_registro).toLocaleDateString('es-MX')+' · '+h.motivo+(h.anulada_at?' · CORREGIDA':'')));
 if(data.administrador){
  const history=document.createElement('details'), summary=document.createElement('summary'), content=document.createElement('div');
  summary.textContent='Historial de viajes';history.append(summary,content);a.append(history);
  history.ontoggle=async()=>{
   if(!history.open)return;
   content.replaceChildren(p('Consultando viajes…'));
   try{
    const trips=await call('r200_historial_viajes_pasajero',{p_telefono:person.telefono});
    content.replaceChildren();
    if(!trips.length)content.append(p('Todavía no hay viajes registrados.'));
    for(const trip of trips){
     const result=trip.estado==='ausente'?'Ausente':trip.estado==='cancelada'?'Cancelado':trip.abordo?(trip.finalizado?'Viaje completado':'Abordó'):'Sin registro de abordaje';
     content.append(p(fechaVisible(trip.fecha)+' · '+trip.origen+' → '+trip.destino+' · '+result));
     if(trip.nota_chofer)content.append(p('Conductor: '+trip.nota_chofer));
     if(trip.nota_admin)content.append(p('Administración: '+trip.nota_admin));
    }
   }catch(error){content.replaceChildren(p(error.message));}
  };
 }
 if(data.administrador&&person.suspendido)a.append(action('Dar segunda oportunidad',async()=>{const reason=prompt('Motivo de la reactivación acordada con el pasajero:');if(reason)await call('r200_reactivar',{p_telefono:person.telefono,p_motivo:reason});}));list.append(a);
 }if(!list.children.length)list.textContent='No hay pasajeros que mostrar.';
}
$('login').onsubmit=async e=>{e.preventDefault();if($('entrar').disabled)return;$('entrar').disabled=true;try{const captchaToken=await security().token();const res=await fetch(API+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({email:$('email').value.trim(),password:$('password').value,gotrue_meta_security:{captcha_token:captchaToken}})});const s=await res.json();$('password').value='';if(!res.ok)throw new Error('No se pudo iniciar sesión. Revisa tu cuenta registrada de RUTA 200.');saveSession({...s,expires_at:Date.now()+s.expires_in*1000});await load();}catch(e){message($('status'),e.message,true);}finally{$('entrar').disabled=false;security().reset().catch(()=>{});}};
$('logout').onclick=async()=>{await avisos.stop({unsubscribe:true});const old=session;saveSession(null);data=null;paquetes.reset();limpiarTransferencias();limpiarRegistro();reservasVistas=null;proximaClave='';$('jornada-nueva').hidden=true;$('mantenimiento-panel').hidden=true;$('panel').hidden=true;$('login-panel').hidden=false;$('password').value='';if(old)fetch(API+'/auth/v1/logout',{method:'POST',headers:{apikey:KEY,Authorization:'Bearer '+old.access_token}}).catch(()=>{});security().reset().catch(()=>{});message($('status'),'Sesión cerrada.');};
$('reintentar-mantenimiento').onclick=load;$('salir-mantenimiento').onclick=()=>$('logout').onclick();
$('actualizar-app').onclick=()=>{const url=new URL(location.href);url.searchParams.set('actualizar',String(Date.now()));location.replace(url.href);};
$('refresh').onclick=load;$('buscar').oninput=()=>{$('lista-reservaciones').open=!!$('buscar').value.trim();renderReservations();};$('buscar-pasajero').oninput=renderPassengers;
const usaModalidad=origen=>Object.hasOwn(rutas,origen);
const etiquetaModalidad=m=>m==='media'?'Media autopista':m==='libre'?'Carretera libre':'Carretera por confirmar';
let filas=[],filaId=0;
function guardarRol(){try{sessionStorage.setItem('r200-rol-borrador',JSON.stringify({conductor:$('conductor').value,salidas:filas.map(f=>({fecha:f.fecha.value,hora:f.hora.value,origen:f.origen.value,modalidad:usaModalidad(f.origen.value)?f.modalidad.value:null}))}));}catch{}}
$('conductor').onchange=()=>{guardarRol();mostrarEncuentros();};
function nuevaFila(valores={}){
 const id=++filaId,wrap=document.createElement('article'),grid=document.createElement('div');grid.className='grid';
 const fila={wrap};for(const [campo,titulo] of [['origen','Origen'],['fecha','Fecha'],['hora','Hora de salida']]){
  const box=document.createElement('div'),label=document.createElement('label'),input=document.createElement(campo==='origen'?'select':'input');
  input.id='rol-'+campo+'-'+id;label.htmlFor=input.id;label.textContent=titulo+' · Salida '+id;
  if(campo==='origen'){for(const origen of Object.keys(rutas)){const opt=document.createElement('option');opt.value=origen;opt.textContent=nombreRuta(origen);input.append(opt);}input.value=valores.origen||'Tepic';}
  else{input.type=campo==='fecha'?'date':'time';input.required=true;input.value=valores[campo]||(campo==='fecha'?today(datosRuta(valores.origen).origen):'');}
  fila[campo]=input;input.onchange=()=>{fila.fecha.min=today(datosRuta(fila.origen.value).origen);guardarRol();};box.append(label,input);grid.append(box);
 }
 const tipoBox=document.createElement('div'),tipoLabel=document.createElement('label'),tipoSelect=document.createElement('select');tipoSelect.id='rol-modalidad-'+id;tipoLabel.htmlFor=tipoSelect.id;tipoLabel.textContent='Carretera';for(const [value,label] of [['','Elige una opción'],['libre','Carretera libre · $250'],['media','Media autopista · $300']]){const op=document.createElement('option');op.value=value;op.textContent=label;tipoSelect.append(op);}tipoSelect.value=valores.modalidad||'';fila.modalidad=tipoSelect;tipoBox.append(tipoLabel,tipoSelect);grid.append(tipoBox);function verTipo(){tipoBox.hidden=!usaModalidad(fila.origen.value);tipoSelect.required=!tipoBox.hidden;tipoSelect.options[1].textContent='Carretera libre · $'+tarifaRuta(fila.origen.value,'libre');tipoSelect.options[2].textContent='Media autopista · $'+tarifaRuta(fila.origen.value,'media');}verTipo();const previo=fila.origen.onchange;fila.origen.onchange=()=>{verTipo();previo();};tipoSelect.onchange=guardarRol;
 fila.fecha.min=today(datosRuta(fila.origen.value).origen);const remove=document.createElement('button');remove.type='button';remove.className='small';remove.textContent='Quitar esta salida';
 remove.onclick=()=>{filas=filas.filter(f=>f!==fila);wrap.remove();guardarRol();};wrap.append(grid,remove);filas.push(fila);$('rol-filas').append(wrap);return fila;
}
$('agregar-salida').onclick=()=>{const last=filas.at(-1);nuevaFila(last?{fecha:last.fecha.value,origen:datosRuta(last.origen.value).regreso}:{});guardarRol();};
let borrador=null;try{borrador=JSON.parse(sessionStorage.getItem('r200-rol-borrador'));}catch{}
for(const s of borrador?.salidas?.length?borrador.salidas:[{}])nuevaFila(s);
$('crear').onsubmit=e=>{e.preventDefault();mutate(async()=>{
 const c=data.conductores.find(x=>x.id===Number($('conductor').value));if(!c)throw new Error('Selecciona un conductor.');
 if(!filas.length)throw new Error('Agrega al menos una salida al rol.');
 const salidas=filas.map(f=>({fecha:f.fecha.value,hora:f.hora.value,origen:f.origen.value,modalidad:usaModalidad(f.origen.value)?f.modalidad.value:null}));
 if(salidas.some(s=>usaModalidad(s.origen)&&!['media','libre'].includes(s.modalidad)))throw new Error('Elige la carretera de cada salida.');
 if(salidas.some(s=>!s.fecha||!s.hora||s.fecha<today(datosRuta(s.origen).origen)))throw new Error('Completa las fechas y horas futuras de todas las salidas.');
 const resumen=salidas.map((s,i)=>(i+1)+'. '+fechaVisible(s.fecha)+' · '+horaVisible(s.hora)+' · '+nombreRuta(s.origen)+(s.modalidad?' · '+etiquetaModalidad(s.modalidad):'')).join('\n');
 if(!confirm('¿Publicar estas '+salidas.length+' salidas de '+c.nombre+'?\n\n'+resumen+'\n\nHoras locales de cada origen. Serán reservables al publicar.'))return;
 const controls=[...$('crear').querySelectorAll('input,select')];for(const el of controls)el.disabled=true;
 try{const result=await call('r200_crear_rol_modalidad',{p_conductor:c.id,p_salidas:salidas});$('rol-filas').replaceChildren();filas=[];nuevaFila();guardarRol();message($('rol-estado'),'Rol publicado: '+result.creadas+' salidas nuevas; '+result.ya_publicadas+' ya estaban publicadas.');}
 finally{for(const el of controls)el.disabled=false;}
 });};
let publicarPaso=0,publicarAsientos=4;
const revisarFechas=$('publicar-revisar-fechas');
const fechasPublicacion=new Set();
const maxFechasPublicacion=31;
const formatoMesPublicacion=new Intl.DateTimeFormat('es-MX',{month:'long',year:'numeric',timeZone:'UTC'});
const formatoDiaPublicacion=new Intl.DateTimeFormat('es-MX',{dateStyle:'full',timeZone:'UTC'});
let agendaPublicacion=new Map(), mesPublicacion;

function fechasVigentes(){
 const minimo=today(datosRuta($('publicar-origen').value).origen);
 return [...fechasPublicacion].filter(fecha=>fecha>=minimo).sort();
}
function mostrarCantidadFechas(){
 const cantidad=fechasVigentes().length;
 $('publicar-fechas-conteo').textContent=cantidad===1?'1 fecha seleccionada':cantidad+' fechas seleccionadas';
}
function mostrarCalendario(){
 const minimo=today(datosRuta($('publicar-origen').value).origen);
 if(!mesPublicacion||mesPublicacion<minimo.slice(0,7))mesPublicacion=minimo.slice(0,7);
 const cursor=new Date(mesPublicacion+'-01T00:00:00Z');
 $('publicar-mes').textContent=formatoMesPublicacion.format(cursor);
 $('publicar-mes-anterior').disabled=mesPublicacion===minimo.slice(0,7);
 const calendario=$('publicar-calendario');
 calendario.replaceChildren();
 for(let i=0;i<cursor.getUTCDay();i++)calendario.append(document.createElement('span'));
 while(cursor.toISOString().slice(0,7)===mesPublicacion){
  const fecha=cursor.toISOString().slice(0,10);
  const fechaBoton=document.createElement('button');
  fechaBoton.type='button';
  fechaBoton.textContent=String(cursor.getUTCDate());
  fechaBoton.setAttribute('aria-label',formatoDiaPublicacion.format(cursor));
  fechaBoton.setAttribute('aria-pressed',String(fechasPublicacion.has(fecha)));
  fechaBoton.disabled=fecha<minimo;
  fechaBoton.onclick=()=>{
   if(fecha<today(datosRuta($('publicar-origen').value).origen))return;
   if(fechasPublicacion.has(fecha))fechasPublicacion.delete(fecha);
   else if(fechasVigentes().length<maxFechasPublicacion)fechasPublicacion.add(fecha);
   else{message($('publicar-error'),'Puedes seleccionar hasta 31 fechas por publicación.',true);return;}
   fechaBoton.setAttribute('aria-pressed',String(fechasPublicacion.has(fecha)));
   message($('publicar-error'),'');
   mostrarCantidadFechas();
   guardarPublicacion();
  };
  calendario.append(fechaBoton);
  cursor.setUTCDate(cursor.getUTCDate()+1);
 }
 mostrarCantidadFechas();
}
function cambiarMesPublicacion(offset){
 const mes=new Date(mesPublicacion+'-01T00:00:00Z');
 mes.setUTCMonth(mes.getUTCMonth()+offset);
 mesPublicacion=mes.toISOString().slice(0,7);
 mostrarCalendario();
}
$('publicar-mes-anterior').onclick=()=>cambiarMesPublicacion(-1);
$('publicar-mes-siguiente').onclick=()=>cambiarMesPublicacion(1);
function mostrarAgenda(){
 revisarFechas.hidden=agendaPublicacion.size===0;
 revisarFechas.replaceChildren();
 for(const [fecha,salida] of agendaPublicacion){
  const fila=document.createElement('div');
  const label=document.createElement('label'), incluir=document.createElement('input'), hora=document.createElement('input');
  incluir.type='checkbox';incluir.checked=salida.incluir;
  hora.type='time';hora.value=salida.hora;hora.disabled=!salida.incluir;
  hora.setAttribute('aria-label','Hora de salida para '+fechaVisible(fecha));
  incluir.onchange=()=>{salida.incluir=incluir.checked;hora.disabled=!salida.incluir;};
  hora.oninput=()=>{salida.hora=hora.value;};
  label.append(incluir,document.createTextNode(' '+fechaVisible(fecha)));
  fila.append(label,hora);revisarFechas.append(fila);
 }
}

try{const draft=JSON.parse(sessionStorage.getItem('r200-publicar-borrador'));if(draft){$('publicar-origen').value=claveRuta(draft.origen);$('publicar-modalidad').value=draft.modalidad||'';const fechas=Array.isArray(draft.fechas)?draft.fechas:[draft.fecha];const minimo=today(datosRuta($('publicar-origen').value).origen);for(const fecha of fechas.slice(0,maxFechasPublicacion)){if(typeof fecha==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(fecha)&&fecha>=minimo&&Number.isFinite(Date.parse(fecha)))fechasPublicacion.add(fecha);}mesPublicacion=fechasVigentes()[0]?.slice(0,7);$('publicar-hora').value=draft.hora||'';$('publicar-encuentro').value=String(draft.encuentro||'').slice(0,160);publicarAsientos=Number.isInteger(draft.asientos)&&draft.asientos>=1&&draft.asientos<=4?draft.asientos:4;}}catch{}
function guardarPublicacion(){try{sessionStorage.setItem('r200-publicar-borrador',JSON.stringify({origen:$('publicar-origen').value,fechas:fechasVigentes(),hora:$('publicar-hora').value,encuentro:$('publicar-encuentro').value,modalidad:$('publicar-modalidad').value,asientos:publicarAsientos}));}catch{}}
function claveEncuentros(){return 'r200-encuentros:'+Number($('conductor').value)+':'+$('publicar-origen').value;}
function puntosGuardados(){try{const a=JSON.parse(localStorage.getItem(claveEncuentros())||'[]');return Array.isArray(a)?a.filter(x=>typeof x==='string'&&x.trim().length>=3&&x.length<=160).slice(0,12):[];}catch{return [];}}
function guardarEncuentro(){const punto=$('publicar-encuentro').value.trim();if(punto.length<3||punto.length>160)return;const puntos=[punto,...puntosGuardados()].filter((x,i,a)=>a.findIndex(y=>y.toLocaleLowerCase()===x.toLocaleLowerCase())===i).slice(0,12);try{localStorage.setItem(claveEncuentros(),JSON.stringify(puntos));}catch{}mostrarEncuentros();}
const encuentroTepic='Oxxo de las Banderas, Tepic';
function puntoPublicacion(){
 return datosRuta($('publicar-origen').value).origen==='Tepic'?encuentroTepic:$('publicar-encuentro').value.trim();
}
function mostrarEncuentros(){
 const fijo=datosRuta($('publicar-origen').value).origen==='Tepic';
 $('encuentro-tepic').hidden=!fijo;
 $('encuentro-manual').hidden=fijo;
 $('publicar-encuentro').required=!fijo;
 if(fijo)return;
 const puntos=[...puntosGuardados(),...(data?.horarios||[]).filter(h=>h.conductor_id===Number($('conductor').value)&&h.origen===datosRuta($('publicar-origen').value).origen).map(h=>h.punto_encuentro)].filter(x=>typeof x==='string'&&x.trim().length>=3&&x.length<=160).map(x=>x.trim()).filter((x,i,a)=>a.findIndex(y=>y.toLocaleLowerCase()===x.toLocaleLowerCase())===i).slice(0,12);
 const select=$('elegir-encuentro'),placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Seleccionar punto…';select.replaceChildren(placeholder);
 for(const punto of puntos){const option=document.createElement('option');option.value=punto;option.textContent=punto;select.append(option);}select.value='';$('encuentros-recientes').hidden=!puntos.length;
}
$('elegir-encuentro').onchange=()=>{if(datosRuta($('publicar-origen').value).origen==='Tepic'||!$('elegir-encuentro').value)return;$('publicar-encuentro').value=$('elegir-encuentro').value;guardarPublicacion();message($('publicar-error'),'');};
function mostrarPublicacion(){
 mostrarEncuentros();
 for(let i=0;i<5;i++)$('publicar-paso-'+i).hidden=i!==publicarPaso;
 const labels=['Tu recorrido','Tus asientos','Hora de salida','Punto de encuentro','Revisa tu salida'];
 $('publicar-progreso').textContent='Paso '+(publicarPaso+1)+' de 5 · '+labels[publicarPaso];
 $('publicar-cantidad').textContent=String(publicarAsientos);$('publicar-atras').hidden=publicarPaso===0;
 $('publicar-menos').disabled=publicarAsientos<=1;$('publicar-mas').disabled=publicarAsientos>=4;
 $('publicar-siguiente').textContent=publicarPaso===4?'Publicar mi viaje →':'Continuar →';
 $('publicar-zona').textContent='Hora local de '+datosRuta($('publicar-origen').value).origen+'.';
 if(publicarPaso===0)mostrarCalendario();
 const recorrido=$('publicar-origen').value;
 const aplica=usaModalidad(recorrido),modo=$('publicar-modalidad').value;
 $('publicar-modalidad-fila').hidden=!aplica;
 $('publicar-modalidad').options[1].textContent='Carretera libre · $'+tarifaRuta(recorrido,'libre');
 $('publicar-modalidad').options[2].textContent='Media autopista · $'+tarifaRuta(recorrido,'media');
 const tarifa='$'+tarifaRuta(recorrido,modo)+' MXN por asiento';
 $('publicar-resumen-modalidad').textContent=aplica?etiquetaModalidad(modo):'';
 for(const precio of document.querySelectorAll('[data-tarifa-publicacion]'))precio.textContent=tarifa;
 $('publicar-resumen-ruta').textContent=nombreRuta(recorrido);
 $('publicar-resumen-fecha').textContent=(fechasVigentes().length===1?fechaVisible(fechasVigentes()[0]):fechasVigentes().length+' fechas')+' · '+($('publicar-hora').value?horaVisible($('publicar-hora').value):'')+' (hora de '+datosRuta(recorrido).origen+')';
 $('publicar-resumen-asientos').textContent=publicarAsientos+' asiento(s) disponibles';$('publicar-resumen-encuentro').textContent=puntoPublicacion();
}
for(const id of ['publicar-hora','publicar-encuentro'])$(id).oninput=guardarPublicacion;
$('publicar-origen').onchange=()=>{guardarPublicacion();mostrarPublicacion();};
$('publicar-modalidad').onchange=()=>{guardarPublicacion();mostrarPublicacion();};
$('publicar-menos').onclick=()=>{publicarAsientos=Math.max(1,publicarAsientos-1);guardarPublicacion();mostrarPublicacion();};
$('publicar-mas').onclick=()=>{publicarAsientos=Math.min(4,publicarAsientos+1);guardarPublicacion();mostrarPublicacion();};
$('publicar-atras').onclick=()=>{if(busy)return;publicarPaso=Math.max(0,publicarPaso-1);message($('publicar-error'),'');mostrarPublicacion();};
$('publicar-otra').onclick=()=>{$('publicar-listo').hidden=true;$('publicar-form').hidden=false;publicarPaso=0;fechasPublicacion.clear();mesPublicacion=undefined;agendaPublicacion.clear();mostrarAgenda();mostrarPublicacion();};
$('publicar-form').onsubmit=e=>{e.preventDefault();if(busy)return;
 const fechas=fechasVigentes(),[fecha]=fechas,hora=$('publicar-hora').value,encuentro=puntoPublicacion(),origen=$('publicar-origen').value;
 const modo=usaModalidad(origen)?$('publicar-modalidad').value:null;
 let error='';
 if(usaModalidad(origen)&&!['media','libre'].includes(modo))error='Elige por qué carretera vas a viajar.';
 if(!fecha)error='Selecciona al menos una fecha vigente en el calendario.';
 if(publicarPaso===2&&!/^\d{2}:\d{2}$/.test(hora))error='Elige la hora de salida.';
 if(publicarPaso===3&&(encuentro.length<3||encuentro.length>160))error='Escribe el punto de encuentro (3 a 160 caracteres).';
 message($('publicar-error'),error,!!error);if(error)return;
 if(publicarPaso===3){
  agendaPublicacion=fechas.length>1
   ? new Map(fechas.map(dia=>[dia,{hora,incluir:true}]))
   : new Map();
  mostrarAgenda();if(datosRuta(origen).origen!=='Tepic')guardarEncuentro();
 }
 if(publicarPaso<4){publicarPaso++;mostrarPublicacion();return;}
 const conductor=Number($('conductor').value);if(!data?.conductores.some(c=>c.id===conductor)){message($('publicar-error'),'Selecciona tu conductor y vehículo.',true);return;}
 const mensual=agendaPublicacion.size>0;
 const salidas=[...agendaPublicacion].filter(([dia,salida])=>salida.incluir&&fechas.includes(dia)).map(([fecha,salida])=>({fecha,hora:salida.hora}));
 if(mensual&&(!salidas.length||salidas.some(s=>!/^\d{2}:\d{2}$/.test(s.hora)))){message($('publicar-error'),'Selecciona por lo menos una fecha y completa su horario.',true);return;}
 const body={p_conductor:conductor,p_fecha:fecha,p_hora:hora,p_origen:origen,p_asientos:publicarAsientos,p_encuentro:encuentro,p_modalidad:modo};
 void mutate(async()=>{const inputs=[$('publicar-origen'),$('publicar-hora'),$('publicar-encuentro'),...revisarFechas.querySelectorAll('input:not(:disabled)')];for(const input of inputs)input.disabled=true;
 try{const result=mensual
  ? await call('r200_publicar_salidas_modalidad',{p_conductor:conductor,p_salidas:salidas,p_origen:origen,p_asientos:publicarAsientos,p_encuentro:encuentro,p_modalidad:modo})
  : await call('r200_publicar_viaje_modalidad',body);
 $('publicar-form').hidden=true;$('publicar-listo').hidden=false;
 message($('publicar-resultado'),mensual
  ? result.creadas+' salidas publicadas. '+result.ya_publicadas+' ya estaban publicadas.'
  : result.ya_publicado?'Esta salida ya estaba publicada. Conservamos sus asientos y punto de encuentro actuales.':'Salida publicada. Ya pueden reservar y puedes ajustar sus lugares en «Mis salidas».');try{sessionStorage.removeItem('r200-publicar-borrador');}catch{}}
 catch(error){message($('publicar-error'),error.message,true);throw error;}finally{for(const input of inputs)input.disabled=false;}
 });
};
mostrarPublicacion();
function cambiarHora(h){
 const button=document.createElement('button');
 button.type='button';button.className='small';button.textContent='Cambiar hora · '+horaVisible(h.hora_salida);button.style.cssText='display:block;width:100%;background:#173e2b;color:white;margin:8px 0 16px;min-height:48px';
 button.onclick=()=>{
  const dialog=document.createElement('dialog'),input=document.createElement('input');
  dialog.style.cssText='border:0;border-radius:18px;width:min(90vw,360px);padding:22px;color:#102943';
  const label=document.createElement('label');
  label.textContent='Nueva hora local de '+h.origen;
  input.type='time';input.required=true;input.value=h.hora_salida.slice(0,5);
  input.style.cssText='display:block;width:100%;font-size:20px;margin:10px 0';
  label.append(input);
  const save=document.createElement('button'),back=document.createElement('button');
  save.textContent='Guardar hora';back.textContent='Volver';back.className='small';
  back.onclick=()=>dialog.close();
  dialog.onclose=()=>dialog.remove();
  const count=Number(h.cupos_ocupados);
  dialog.append(p(h.fecha.split('-').reverse().join('/')+' · '+h.origen+' → '+h.destino+' · '+horaVisible(h.hora_salida)),label);
  if(count)dialog.append(p('Hay '+count+' asiento(s) reservado(s). Después de guardar, abre Ver pasajeros para avisarles por WhatsApp.'));
  dialog.append(save,back);document.body.append(dialog);dialog.showModal();
  save.onclick=()=>{
   if(busy||!input.reportValidity())return;
   const next=input.value;
   if(next===h.hora_salida.slice(0,5))return dialog.close();
   if(!confirm('¿Cambiar de '+horaVisible(h.hora_salida)+' a '+horaVisible(next)+'?'+(count?' Las reservaciones se conservarán.':'')))return;
   dialog.close();
   void mutate(async()=>{
    await call('r200_cambiar_hora',{p_horario:h.id,p_actual:h.hora_salida,p_nueva:next,p_ocupados:count});
    message($('status'),'Hora actualizada a las '+horaVisible(next)+'. Se conservaron las reservas.');
   }).then(saved=>{if(saved){const detalles=$('pasajeros-salida-'+h.id);if(detalles)detalles.open=true;}});
  };
 };
 return button;
}
function ajusteAsientos(h){
 const wrap=document.createElement('section');wrap.className='ajuste-asientos';const heading=document.createElement('h3');heading.textContent='Asientos disponibles';
 let disponibles=Math.max(0,Number(h.cupos_totales)-Number(h.cupos_ocupados));const max=Math.max(0,4-Number(h.cupos_ocupados));
 const counter=document.createElement('div');counter.className='seat-counter';const minus=document.createElement('button'),output=document.createElement('output'),plus=document.createElement('button'),save=document.createElement('button'),status=document.createElement('p');
 minus.type=plus.type=save.type='button';minus.textContent='−';plus.textContent='+';minus.ariaLabel='Reducir asientos disponibles';plus.ariaLabel='Aumentar asientos disponibles';save.textContent='Aceptar';status.className='muted';status.setAttribute?.('role','status');
 const update=()=>{output.textContent=String(disponibles);minus.disabled=disponibles===0;plus.disabled=disponibles>=max;};
 minus.onclick=()=>{disponibles=Math.max(0,disponibles-1);update();};plus.onclick=()=>{disponibles=Math.min(max,disponibles+1);update();};
 save.onclick=()=>{if(busy)return;void mutate(async()=>{try{const result=await call('r200_ajustar_disponibles',{p_horario:h.id,p_disponibles:disponibles,p_ocupados_esperados:Number(h.cupos_ocupados),p_total_esperado:Number(h.cupos_totales)});message($('status'),'Actualizado: '+result.disponibles+' asiento(s) disponibles.');}catch(error){message(status,error.message,true);throw error;}});};
 counter.append(minus,output,plus);wrap.append(heading,counter,save,status,p('Las reservas confirmadas se conservan.'));update();return wrap;
}

const huella=setupOperatorPasskeys({getSession:async()=>{await access();return session;},canRegister:()=>!!(session&&data&&!busy),canStart:()=>!busy&&!$('entrar').disabled,getCaptcha:()=>security().token({wait:true}),onSession:async s=>{saveSession(s);await load();},onDiagnostic:diagnosticoHuella,onBusy:value=>{busy=value;$('entrar').disabled=value;if(!value)security().reset().catch(()=>{});}});
const avisos=setupDriverNotifications({getToken:access,onReservation:()=>{if(session&&!busy)void load();}});
if(session)load();else security();

setInterval(()=>{if(session&&data&&!busy&&!document.hidden)void load();},20000);

$('navegar-salidas').onclick=()=>{cambiarFiltroViajes('proximos');abrirVista('viajes');};
$('publicar-ver-salidas').onclick=()=>{cambiarFiltroViajes('proximos');abrirVista('viajes');};
$('navegar-reservas').onclick=()=>{abrirVista('reservas');$('lista-reservaciones').open=true;};

function abrirVista(vista){for(const id of ['publicar','viajes','reservas'])$('vista-'+id).hidden=id!==vista;const el=$('vista-'+vista);el.scrollIntoView?.({behavior:'smooth',block:'start'});}
$('jornada-publicar').onclick=()=>abrirVista('publicar');
$('jornada-nueva-ver').onclick=()=>{$('navegar-reservas').onclick();$('jornada-nueva').hidden=true;};
let reservasVistas=null,proximaClave='';
function salidaInstante(h){const utc=new Date(h.fecha+'T'+h.hora_salida+'Z').getTime();return utc+(h.origen==='Tepic'?7:6)*3600000;}
function renderJornada(){
 const viajes=data.horarios.filter(visible),hoy=viajes.filter(h=>grupoViaje(h)==='hoy');
 $('jornada-viajes').textContent=String(hoy.filter(h=>h.activo).length);
 const confirmadas=data.reservaciones.filter(r=>r.estado==='confirmada'&&viajes.some(h=>h.id===r.horario_id));
 $('jornada-pasajeros').textContent=String(confirmadas.filter(r=>hoy.some(h=>h.id===r.horario_id)).reduce((n,r)=>n+Number(r.asientos),0));
 const proximas=viajes.filter(h=>h.activo&&!h.cancelado_at&&salidaInstante(h)>Date.now()).sort((a,b)=>salidaInstante(a)-salidaInstante(b));
 const h=proximas[0],key=JSON.stringify(h||null);const box=$('jornada-proxima-contenido');
 if(key!==proximaClave){proximaClave=key;box.replaceChildren();
  if(!h){box.append(p('No tienes próximas salidas.'));}
  else{const date=p(fechaProximaSalida(h.fecha,h.origen)+' · Hora de '+h.origen),time=p(horaVisible(h.hora_salida));time.className='proxima-hora';const route=p(h.origen+' → '+h.destino);route.className='proxima-ruta';const cupos=p(h.cupos_ocupados+' de '+h.cupos_totales+' lugares reservados');cupos.className='proxima-cupos';box.append(time,route,date,p('Encuentro: '+(h.punto_encuentro||'Consulta el punto de encuentro de tu salida.')),cupos);const list=tripPassengerList(h);list.id='proxima-pasajeros-'+h.id;list.children[0].textContent='Ver mis pasajeros';box.append(list);const button=document.createElement('button');button.textContent='Ajustar lugares disponibles';button.onclick=()=>{cambiarFiltroViajes('proximos');abrirVista('viajes');const tarjeta=$('viaje-'+h.id);if(tarjeta){const carro=tarjeta.closest('.salidas-por-carro');if(carro)carro.open=true;tarjeta.open=true;const opciones=$('administrar-viaje-'+h.id);if(opciones)opciones.open=true;tarjeta.scrollIntoView?.({behavior:'smooth',block:'nearest'});}};const cancel=action('Cancelar salida',()=>cancelarViaje(h));cancel.className='small cancelar-viaje';box.append(button,cancel);}
 }
 const ids=new Set(data.reservaciones.filter(r=>r.estado==='confirmada').map(r=>String(r.id)));
 if(reservasVistas){const nuevas=confirmadas.filter(r=>!reservasVistas.has(String(r.id)));if(nuevas.length){const r=nuevas[0],trip=viajes.find(h=>h.id===r.horario_id);$('jornada-nueva-texto').textContent=r.nombre_pasajero+' · '+r.asientos+' lugar(es) · '+(trip?fechaVisible(trip.fecha)+' · '+horaVisible(trip.hora_salida):'Consulta tu salida');$('jornada-nueva').hidden=false;}}
 reservasVistas=ids;
}
