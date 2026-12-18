import {setupTripSharing} from './rastreo-boleto.js';
import {rpc,saveTicket,ticketLink} from './r200.js';
import {fotosVehiculos} from './vehiculos.js';
const $=id=>document.getElementById(id),key=location.hash.slice(1);let ticket,busy=false;
function message(el,text,error=false){
 el.textContent=text;
 el.style.color=error?'#842720':'#24392c';
}

let pago=null, versionPago=0, editandoPago=false, mostrarTransferencia=false;
function etiquetaPago(){
 if(pago?.estado==='pagado')return 'Pagado por transferencia';
 if(pago?.estado==='pendiente')return 'Pago pendiente de verificar';
 if(ticket?.estado!=='confirmada')return '';
 return mostrarTransferencia&&pago?.cuenta?'Transferencia antes de abordar':'Efectivo antes de abordar';
}
function mostrarPago(){
 const cuenta=mostrarTransferencia?pago?.cuenta:null;
 const activo=ticket?.estado==='confirmada';
 $('pago-estado').textContent=etiquetaPago();
 $('pago-opciones').hidden=!activo||!pago?.disponible||pago.estado!=='sin_reporte';
 $('pago-datos').hidden=!activo||!cuenta;
 $('pago-reportar').hidden=!(pago?.reportable&&(mostrarTransferencia||!activo||!pago.disponible));
 const detalles=cuenta?['Banco: '+cuenta.banco,'Titular: '+cuenta.titular,'CLABE: '+cuenta.clabe,
  'Importe: $'+ticket.total+' MXN · Concepto: '+$('folio').textContent]:['','','',''];
 for(const [i,id] of ['pago-banco','pago-titular','pago-clabe','pago-concepto'].entries())$(id).textContent=detalles[i];
 $('pago-boleto').hidden=!activo&&!pago?.reportable&&!etiquetaPago();
}
async function consultarPago(accion='ver',rastreo=null){
 if(editandoPago&&accion!=='ver')return;
 const version=++versionPago;
 editandoPago=true;
 for(const boton of $('pago-boleto').querySelectorAll('button'))boton.disabled=true;
 try{
  const resultado=await rpc('r200_pago_boleto',{p_clave:key,p_accion:accion,p_rastreo:rastreo});
  if(version!==versionPago)return;
  pago=resultado;
  if(accion==='transferencia'||(accion==='ver'&&pago.cuenta))mostrarTransferencia=true;
  if(accion==='reportar')$('pago-rastreo').value='';
  message($('pago-mensaje'),'');
  mostrarPago();
 }catch(e){if(version===versionPago)message($('pago-mensaje'),e.message,true);}
 finally{if(version===versionPago){editandoPago=false;for(const boton of $('pago-boleto').querySelectorAll('button'))boton.disabled=false;}}
}
$('pago-efectivo').onclick=()=>{mostrarTransferencia=false;mostrarPago();};
$('pago-transferencia').onclick=()=>consultarPago('transferencia');
$('pago-reportar').onsubmit=e=>{e.preventDefault();void consultarPago('reportar',$('pago-rastreo').value.trim());};
$('pago-copiar').onclick=async()=>{
 try{await navigator.clipboard.writeText(pago.cuenta.clabe);message($('pago-mensaje'),'CLABE copiada.');}
 catch{message($('pago-mensaje'),'Puedes copiar la CLABE seleccionando los 18 dígitos.',true);}
};
function horaPasajero(hora){
 const [h,m]=hora.split(':').map(Number);
 return (h%12||12)+':'+String(m).padStart(2,'0')+(h<12?' AM':' PM');
}
function zonaSalida(origen){
 return origen==='Tepic'?'Hora de Tepic':/^(Mezcales|Las Juntas)/.test(origen)?'Hora de Bahía':'Hora de '+origen;
}
let llegadaOcupada=false, llegadaRegistrada=false, ventanaLlegadaAnterior='';
function ventanaLlegada(t,ahora=Date.now()){
 if(t?.estado!=='confirmada')return 'oculta';
 const salida=Date.parse(t.salida);
 if(!Number.isFinite(salida))return 'sin-hora';
 if(ahora<salida-30*60000)return 'espera';
 if(ahora>salida+2*3600000)return 'cerrada';
 return 'activa';
}
function actualizarBotonLlegada(t=ticket){
 const ventana=ventanaLlegada(t);
 const button=$('llegada-boleto'), estado=$('estado-llegada');
 button.hidden=ventana==='oculta';
 button.disabled=ventana!=='activa'||llegadaOcupada||llegadaRegistrada;
 if(ventana!==ventanaLlegadaAnterior){
  ventanaLlegadaAnterior=ventana;
  estado.textContent=ventana==='espera'?'Se activará 30 minutos antes de la salida.':
   ventana==='sin-hora'?'No podemos verificar la hora de salida. Actualiza tu boleto.':
   ventana==='cerrada'?'El plazo para avisar tu llegada terminó.':
   ventana==='activa'?(llegadaRegistrada?'Tu llegada quedó registrada en el panel del conductor.':'Avisa a tu conductor que estás en el punto de encuentro.'):'';
 }
}
function actualizarEncuentro(t){
 const punto=t.punto_encuentro?.trim();
 const activo=t.estado==='confirmada';
 const mapa=$('mapa-encuentro');
 mapa.hidden=!activo||!punto;
 if(!mapa.hidden){
  const consulta=punto.toLowerCase().includes(t.origen.toLowerCase())?punto:punto+', '+t.origen;
  mapa.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(consulta);
 }
 actualizarBotonLlegada(t);
}
$('llegada-boleto').onclick=async()=>{
 if(ventanaLlegada(ticket)!=='activa'||llegadaOcupada||llegadaRegistrada)return;
 llegadaOcupada=true;
 actualizarBotonLlegada();
 try{
  const avisado=await rpc('r200_llegue_pasajero',{p_clave:key});
  llegadaRegistrada=!!avisado;
  $('estado-llegada').textContent=avisado?'Tu llegada quedó registrada en el panel del conductor.':'No se puede registrar la llegada en este momento. Actualiza tu boleto.';
 }catch{
  $('estado-llegada').textContent='No se pudo confirmar tu aviso. Revisa tu conexión y vuelve a intentar.';
 }finally{llegadaOcupada=false;actualizarBotonLlegada();}
};
function render(t){
 actualizarEncuentro(t);
 $('zona-hora').textContent=zonaSalida(t.origen);
 $('modalidad-boleto-fila').hidden=!t.modalidad;
 $('modalidad-boleto').textContent=t.modalidad==='media'?'Media autopista':t.modalidad==='libre'?'Carretera libre':'';
 const cambio=$('aviso-hora-boleto');
 cambio.hidden=!(t.estado==='confirmada'&&t.hora_anterior&&t.hora_anterior!==t.hora);
 cambio.textContent=cambio.hidden?'':'Cambió tu horario. Tu salida ahora es a las '+horaPasajero(t.hora)+' (hora de '+t.origen+'). Antes era a las '+horaPasajero(t.hora_anterior)+'. Tu reservación sigue confirmada.';
 ticket=t;$('encuentro-boleto').hidden=!t.punto_encuentro;$('encuentro-boleto').textContent=t.punto_encuentro?'Punto de encuentro: '+t.punto_encuentro:'';const foto=fotosVehiculos[t.vehiculo_id];const img=$('foto-carro');img.hidden=!foto;if(foto){img.src=foto.src;img.alt=foto.alt;}$('conductor-boleto').textContent='Conductor: '+(t.conductor||'Por confirmar');
 for(const [id,value] of Object.entries({folio:t.folio_corto||'R200-'+t.folio.toUpperCase(),fecha:t.fecha,hora:horaPasajero(t.hora),origen:t.origen,destino:t.destino,asientos:t.asientos+' lugar(es)',pasajero:t.pasajero,telefono:t.telefono,vehiculo:t.vehiculo,total:'$'+t.total+' MXN'}))$(id).textContent=value;
 $('folio').style.fontSize=t.folio_corto?'':'15px';$('folio').style.overflowWrap='anywhere';
 $('confirmacion').textContent=t.estado==='confirmada'?'🎟️ RESERVACIÓN CONFIRMADA':t.estado==='cancelada'?(t.viaje_cancelado?'VIAJE CANCELADO':'RESERVACIÓN CANCELADA'):'AUSENCIA REGISTRADA';
 $('detalle-estado').textContent=t.estado==='cancelada'?(t.viaje_cancelado?'El conductor canceló este viaje.':t.cancelada_por_conductor?'El conductor canceló tu reservación.':'Reservación cancelada.')+(t.motivo_cancelacion?' Motivo: '+t.motivo_cancelacion:''):'Estado verificado en RUTA 200';
 $('cancelar').hidden=t.estado!=='confirmada';$('cancelar').disabled=Date.now()>new Date(t.cancelable_hasta).getTime();
 $('limite').textContent='Puedes cancelar hasta el '+new Intl.DateTimeFormat('es-MX',{timeZone:t.origen==='Tepic'?'America/Mazatlan':'America/Mexico_City',dateStyle:'short',timeStyle:'short'}).format(new Date(t.cancelable_hasta))+' (hora de '+t.origen+').';
 mostrarPago();void consultarPago();
 $('descargar-boleto').disabled=false;
 $('compartir').disabled=false;saveTicket(key,t);
 message($('estado-boleto'),'Guarda este enlace privado: permite consultar y cancelar tu reserva. Compártelo solo con personas de confianza.');
}
async function load(){
 if(!/^[a-f0-9]{64}$/.test(key)){message($('estado-boleto'),'Este enlace no contiene una reservación verificable. Vuelve al inicio para reservar.',true);return;}
 try{render(await rpc('r200_boleto',{p_clave:key}));void checkReview();}catch(e){message($('estado-boleto'),e.message+' Si acabas de reservar y hubo un problema de conexión, pulsa Actualizar boleto.',true);}
}
setupTripSharing(key,$('compartir'));
$('actualizar-boleto').onclick=load;
$('cancelar').onclick=async()=>{if(busy||!ticket||!confirm('¿Cancelar esta reservación y liberar tus '+ticket.asientos+' asiento(s)?'))return;busy=true;$('cancelar').disabled=true;try{render(await rpc('r200_cancelar',{p_clave:key}));}catch(e){message($('estado-boleto'),e.message,true);}finally{busy=false;}};
$('compartir').onclick=()=>{if(!ticket)return;const text='🎟️ RUTA 200\n'+ticket.pasajero+'\n'+ticket.origen+' → '+ticket.destino+'\n'+ticket.fecha+' · '+ticket.hora+' (hora de '+ticket.origen+')\n'+ticket.asientos+' asiento(s) · $'+ticket.total+' MXN\nEstado: '+ticket.estado+(ticket.punto_encuentro?'\nEncuentro: '+ticket.punto_encuentro:'')+'\nVehículo: '+ticket.vehiculo+'\nEnlace privado: '+ticketLink(key);window.open('https://wa.me/?text='+encodeURIComponent(text),'_blank','noopener');};
$('descargar-boleto').onclick=()=>{
 if(!ticket)return;
 try{
  const canvas=document.createElement('canvas');
  canvas.width=840;
  const ctx=canvas.getContext('2d');
  if(!ctx)throw new Error('Canvas indisponible');
  const lines=[];
  function add(value,size,color,bold=false){
   const font=(bold?'bold ':'')+size+'px Arial';
   ctx.font=font;
   let line='';
   for(const word of String(value).split(/\s+/)){
    if(line&&ctx.measureText(line+' '+word).width>744){lines.push({line,font,color,size});line='';}
    if(line)line+=' ';
    for(const char of word){
     if(ctx.measureText(line+char).width>744){lines.push({line,font,color,size});line='';}
     line+=char;
    }
   }
   if(line)lines.push({line,font,color,size});
  }
  const gold='#ffd36b',white='#ffffff';
  add('RUTA 200',52,gold,true);
  add('Kilómetros que nos acercan',28,white);
  add($('confirmacion').textContent.replace('🎟️ ',''),34,gold,true);
  for(const [label,id] of [['Folio','folio'],['Fecha','fecha'],['Salida','hora'],['','zona-hora'],['Origen','origen'],['Destino','destino'],['Carretera','modalidad-boleto'],['Asientos','asientos'],['Pasajero','pasajero'],['Teléfono','telefono'],['Vehículo','vehiculo'],['','conductor-boleto'],['','encuentro-boleto'],['Total','total']]){
   const value=$(id).textContent;
   if(value)add(label?label+': '+value:value,30,white);
  }
  if(etiquetaPago())add(etiquetaPago(),28,gold);
  else add($('detalle-estado').textContent,26,white);
  add('Consulta tu boleto en línea para ver cambios.',24,'#b9cee2');
  const photo=$('foto-carro');
  const hasPhoto=!photo.hidden&&photo.complete&&photo.naturalWidth>0&&photo.naturalHeight>0;
  const photoHeight=hasPhoto?Math.min(420,744*photo.naturalHeight/photo.naturalWidth):0;
  canvas.height=96+lines.reduce((height,row)=>height+row.size+14,0)+(hasPhoto?photoHeight+16:0);
  ctx.fillStyle='#061426';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.strokeStyle=gold;ctx.lineWidth=4;ctx.strokeRect(14,14,812,canvas.height-28);
  let y=48;
  ctx.textBaseline='top';
  for(const row of lines){ctx.font=row.font;ctx.fillStyle=row.color;ctx.fillText(row.line,48,y);y+=row.size+14;}
  if(hasPhoto){const width=photoHeight*photo.naturalWidth/photo.naturalHeight;ctx.drawImage(photo,(840-width)/2,y+8,width,photoHeight);}
  const link=document.createElement('a');
  link.href=canvas.toDataURL('image/png');
  link.download='Boleto-RUTA200-'+(ticket.folio_corto||ticket.folio).replace(/[^a-z0-9-]/gi,'')+'.png';
  link.click();
  message($('estado-descarga'),'Revisa las descargas de tu celular.');
 }catch{
  message($('estado-descarga'),'No pudimos guardar la imagen. Puedes intentar de nuevo o tomar una captura.',true);
 }
};
async function checkReview(){
 if(ticket?.estado!=='confirmada'||Date.parse(ticket.salida)>Date.now())return;
 try{
  const result=await rpc('r200_resena_boleto',{p_clave:key});
  if(!result.habilitada)return;
  $('resena-viaje').hidden=false;
  if(result.enviada)reviewSent();
 }catch{ /* El boleto sigue disponible si la consulta de reseña falla. */ }
}
function reviewSent(){
 $('resena-form').hidden=true;
 message($('estado-resena'),'Gracias. Tu reseña se guardó para tu conductor.');
}
$('resena-form').onsubmit=async event=>{
 event.preventDefault();
 const control=$('enviar-resena');
 if(control.disabled)return;
 control.disabled=true;
 try{
  await rpc('r200_resena_boleto',{p_clave:key,p_estrellas:Number($('resena-estrellas').value),p_comentario:$('resena-comentario').value.trim()});
  reviewSent();
 }catch(error){message($('estado-resena'),error.message,true);}
 finally{control.disabled=false;}
};
load();

setInterval(()=>{if(ticket?.estado==='confirmada'&&!busy&&!document.hidden)void load();},20000);
setInterval(()=>{if(!document.hidden)actualizarBotonLlegada();},1000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)actualizarBotonLlegada();});
